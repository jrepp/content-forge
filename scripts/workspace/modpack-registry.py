# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Inventory local Minecraft client inputs using newline-terminated JSON over stdin/stdout."""

import hashlib
import io
import json
import os
import re
import stat
import sys
import tempfile
import tomllib
import zipfile
import zlib
from collections import defaultdict
from contextlib import contextmanager
from pathlib import Path, PurePosixPath

MIB = 1024 * 1024
MAX_ARCHIVE = 1024 * MIB
MAX_MEMBER = 128 * MIB
MAX_METADATA = MIB
MAX_NESTED = 64 * MIB
MAX_CENTRAL_DIRECTORY = 64 * MIB
MAX_DEPTH = 5
MAX_MEMBERS = 600_000
MAX_PACK_BYTES = 8 * 1024 * MIB
MAX_ARCHIVES = 4_000
MOD_ID = re.compile(r"[a-z][a-z0-9_-]{1,63}")
FORGE_MOD_ID = re.compile(r"[a-zA-Z][a-zA-Z0-9_.-]{0,63}")
TAG_TARGET = re.compile(r"data/[^/]+/tags/.+\.json")
SEMANTIC = re.compile(
    r"([0-9]{1,10}(?:\.[0-9]{1,10})*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*|))?"
    r"(?:\+.*)?"
)
WILDCARD = re.compile(r"([0-9]{1,10}(?:\.[0-9]{1,10})?)(?:\.[xX*])+(?:\+.*)?")
PRERELEASE_NUMBER = re.compile(r"0|[1-9][0-9]*")
OPAQUE = re.compile(r"[a-zA-Z0-9_.+-]+")
MODRINTH_HASHES = {"sha1": re.compile(r"[a-fA-F0-9]{40}"), "sha512": re.compile(r"[a-fA-F0-9]{128}")}
DEPENDENCY_KINDS = ("depends", "recommends", "suggests", "breaks", "conflicts")
READ_ERRORS = (OSError, EOFError, ValueError, zipfile.BadZipFile, NotImplementedError, RuntimeError, zlib.error)


class InventoryLimit(ValueError):
    pass


def relative_member(name):
    return (
        len(name) <= 1024
        and "\\" not in name
        and ":" not in name
        and all(ord(char) >= 32 and ord(char) != 127 for char in name)
        and all(part not in ("", ".", "..") for part in name.split("/"))
    )


def resource_target(name):
    parts = name.split("/")
    return len(parts) >= 3 and parts[0] in ("assets", "data") and relative_member(name)


def semantic(value):
    match = SEMANTIC.fullmatch(value) if len(value) <= 512 else None
    if not match:
        return None
    numbers = tuple(int(part) for part in match[1].split("."))
    if any(number > 2_147_483_647 for number in numbers):
        return None
    # Releases sort after pre-releases. Numeric identifiers sort before text.
    prerelease = match[2]
    identifiers = tuple(
        (0, len(part), part) if PRERELEASE_NUMBER.fullmatch(part) else (1, part)
        for part in prerelease.split(".")
    ) if prerelease else ()
    return numbers, (prerelease is None, identifiers)


def predicate_term(version, term):
    if term == "*":
        return True
    if len(term) > 512 or any(char.isspace() for char in term):
        return None
    operator, reference = re.fullmatch(r"(>=|<=|=|>|<|~|\^)?(.*)", term).groups()
    operator = operator or "="
    installed = semantic(version)
    wildcard = WILDCARD.fullmatch(reference)
    if wildcard:
        prefix = semantic(wildcard[1])
        if operator != "=" or installed is None or prefix is None:
            return None
        prefix = prefix[0]
        return (installed[0] + (0, 0))[:len(prefix)] == prefix
    expected = semantic(reference)
    if installed is None or expected is None:
        if operator == "=" and OPAQUE.fullmatch(reference):
            return version == reference
        return None

    count = max(len(installed[0]), len(expected[0]), 2)
    left = (installed[0] + (0,) * (count - len(installed[0])), installed[1])
    right = (expected[0] + (0,) * (count - len(expected[0])), expected[1])
    if operator in ("~", "^"):
        components = 2 if operator == "~" else 1
        return left >= right and left[0][:components] == right[0][:components]
    return {"=": left == right, "<": left < right, ">": left > right,
            ">=": left >= right, "<=": left <= right}[operator]


def matches(version, ranges):
    alternatives = ranges if isinstance(ranges, list) else [ranges]
    if not alternatives:
        return None
    results = []
    for alternative in alternatives:
        if not isinstance(alternative, str) or not alternative or not version:
            results.append(None)
            continue
        terms = [predicate_term(version, item.strip()) for item in alternative.split(" ") if item.strip()]
        results.append(None if not terms or None in terms else all(terms))
    return True if True in results else None if None in results else False


def normalize_forge_id(raw):
    if not isinstance(raw, str):
        return None
    cleaned = raw.strip()
    if not FORGE_MOD_ID.fullmatch(cleaned):
        return None
    return cleaned.lower().replace(".", "_")


def parse_manifest_headers(raw_bytes):
    text = raw_bytes.decode("utf-8", errors="replace")
    unfolded = re.sub(r"\r?\n ", "", text)
    headers = {}
    for line in unfolded.splitlines():
        if ":" in line:
            key, val = line.split(":", 1)
            headers[key.strip()] = val.strip()
    return headers


def maven_matches(version, range_spec):
    if not range_spec or range_spec in ("*", "ANY"):
        return True
    if not version or not isinstance(range_spec, str):
        return None
    spec = range_spec.strip()
    if not (spec[0] in "[(" and spec[-1] in "])"):
        return matches(version, spec)
    installed = semantic(version.split("-")[0]) or semantic(version)
    if installed is None:
        return None
    # Maven ranges can contain comma-separated intervals such as [1.0,2.0),[2.1,)
    intervals = re.findall(r"[\[\(][^\]\)]+[\]\)]", spec)
    if not intervals:
        return None
    for interval in intervals:
        inc_low = interval[0] == "["
        inc_high = interval[-1] == "]"
        inner = interval[1:-1]
        if "," not in inner:
            ref = semantic(inner.strip().split("-")[0]) or semantic(inner.strip())
            if ref is None:
                continue
            cnt = max(len(installed[0]), len(ref[0]), 2)
            l_num = installed[0] + (0,) * (cnt - len(installed[0]))
            r_num = ref[0] + (0,) * (cnt - len(ref[0]))
            if inc_low and inc_high and l_num == r_num:
                return True
            continue
        low_s, high_s = [p.strip() for p in inner.split(",", 1)]
        ok = True
        if low_s:
            low = semantic(low_s.split("-")[0]) or semantic(low_s)
            if low is None:
                return None
            cnt = max(len(installed[0]), len(low[0]), 2)
            l_num = installed[0] + (0,) * (cnt - len(installed[0]))
            r_num = low[0] + (0,) * (cnt - len(low[0]))
            ok = ok and (l_num >= r_num if inc_low else l_num > r_num)
        if high_s:
            high = semantic(high_s.split("-")[0]) or semantic(high_s)
            if high is None:
                return None
            cnt = max(len(installed[0]), len(high[0]), 2)
            l_num = installed[0] + (0,) * (cnt - len(installed[0]))
            r_num = high[0] + (0,) * (cnt - len(high[0]))
            ok = ok and (l_num <= r_num if inc_high else l_num < r_num)
        if ok:
            return True
    return False


class Inventory:
    def __init__(self, spec):
        self.spec = spec
        self.issues = set()
        self.overlaps = []
        self.nested_candidates = []
        self.mergeable_tags = set()
        self.mods = []
        self.bundles = []
        self.candidates = defaultdict(list)
        self.bytes_used = 0
        self.entries_used = 0
        self.archives_used = 0

    def issue(self, source, message):
        self.issues.add(f"{source}: {message}")

    def digest(self, stream, limit, destination=None, extra_hashes=()):
        if self.bytes_used >= MAX_PACK_BYTES:
            raise InventoryLimit("pack byte limit exceeded")
        digest = hashlib.sha256()
        size = 0
        while chunk := stream.read(MIB):
            size += len(chunk)
            self.bytes_used += len(chunk)
            if size > limit or self.bytes_used > MAX_PACK_BYTES:
                raise InventoryLimit("byte limit exceeded")
            digest.update(chunk)
            for extra_hash in extra_hashes:
                extra_hash.update(chunk)
            if destination is not None:
                destination.write(chunk)
        return digest.hexdigest(), size

    def archive_member(self, archive, info, limit, destination=None, extra_hashes=()):
        if info.file_size > limit:
            raise InventoryLimit("member size limit exceeded")
        if stat.S_ISLNK(info.external_attr >> 16):
            raise ValueError("symbolic-link entry")
        with archive.open(info) as stream:
            digest, size = self.digest(stream, limit, destination, extra_hashes)
        if size != info.file_size:
            raise ValueError("entry size mismatch")
        return digest, size

    def record_content(self, content, target, size_hint, read):
        if size_hint <= MAX_METADATA and TAG_TARGET.fullmatch(target):
            with io.BytesIO() as data:
                digest, size = read(data)
                try:
                    data.seek(0)
                    tag = json.load(data)
                except (ValueError, RuntimeError):
                    tag = None
                if isinstance(tag, dict) and tag.get("replace", False) is False and isinstance(tag.get("values"), list):
                    self.mergeable_tags.add((target, digest))
        else:
            digest, size = read(None)
        content.append({"target": target, "sha256": digest, "size": size})

    def metadata(self, archive, info, source):
        try:
            with io.BytesIO() as data:
                self.archive_member(archive, info, MAX_METADATA, data)
                data.seek(0)
                value = json.load(data)
                if isinstance(value, dict):
                    return value
        except READ_ERRORS:
            pass
        self.issue(source, f"unreadable or invalid {info.filename}")
        return None

    def add_mod(self, mod_id, version, source, digest, dependencies, content, aliases=(), active=True):
        self.mods.append({
            "id": mod_id, "version": version, "source": source, "sha256": digest,
            "dependencies": dependencies, "content": content,
        })
        if active:
            for candidate in {mod_id, *aliases}:
                self.candidates[candidate].append(version)

    def dependencies(self, metadata, label):
        result = []
        for kind in DEPENDENCY_KINDS:
            declared = metadata.get(kind, {})
            if not isinstance(declared, dict):
                self.issue(label, f"invalid {kind} declaration")
                continue
            for dep, constraint in sorted(declared.items()):
                if not MOD_ID.fullmatch(dep):
                    self.issue(label, f"invalid {kind} dependency ID")
                    continue
                if not isinstance(constraint, str):
                    if not isinstance(constraint, list) or not all(isinstance(item, str) for item in constraint):
                        self.issue(label, f"invalid {kind} constraint for {dep}")
                        constraint = []
                result.append({"id": dep, "kind": kind, "range": constraint})
        return result

    @contextmanager
    def open_archive(self, stream):
        self.archives_used += 1
        if self.archives_used > MAX_ARCHIVES:
            raise InventoryLimit("archive count limit exceeded")
        # Preflight with the stdlib ZIP footer reader so oversized central
        # directories are rejected before ZipFile allocates their records.
        footer = zipfile._EndRecData(stream)
        if footer is None:
            raise zipfile.BadZipFile("missing ZIP footer")
        if footer[zipfile._ECD_SIZE] > MAX_CENTRAL_DIRECTORY:
            raise InventoryLimit("central directory size limit exceeded")
        if self.entries_used + footer[zipfile._ECD_ENTRIES_TOTAL] > MAX_MEMBERS:
            raise InventoryLimit("archive entry count limit exceeded")
        with zipfile.ZipFile(stream) as archive:
            infos = archive.infolist()
            if self.entries_used + len(infos) > MAX_MEMBERS:
                raise InventoryLimit("archive entry count limit exceeded")
            self.entries_used += len(infos)
            yield archive, infos

    def archive(self, stream, source, label, kind, fallback_id, digest, depth=0):
        metadata = {}
        content = []
        try:
            with self.open_archive(stream) as (archive, infos):
                self.read_archive(archive, infos, label, source, kind, metadata, content, depth)
        except InventoryLimit as error:
            self.issue(label, str(error))
        except READ_ERRORS:
            self.issue(label, "unreadable JAR")
        mod_id = "minecraft" if kind == "core" else fallback_id
        version = self.spec["minecraft"] if kind == "core" else None
        valid_id = False
        declared_id = metadata.get("id")
        loader_type = metadata.get("_loader", "fabric")
        if kind != "core":
            if loader_type in ("forge", "neoforge"):
                norm = normalize_forge_id(declared_id)
                if norm:
                    mod_id = norm
                    valid_id = True
            elif isinstance(declared_id, str) and MOD_ID.fullmatch(declared_id):
                mod_id = declared_id
                valid_id = True
            declared_version = metadata.get("version")
            if isinstance(declared_version, str) and declared_version.strip():
                version = declared_version
        aliases = metadata.get("provides", [])
        if not isinstance(aliases, list) or not all(
            isinstance(item, str) and (MOD_ID.fullmatch(item) or (loader_type in ("forge", "neoforge") and normalize_forge_id(item)))
            for item in aliases
        ):
            self.issue(label, "invalid Fabric provides declaration")
            aliases = []
        environment = metadata.get("environment", "*")
        if environment not in ("*", "client", "server"):
            self.issue(label, "unsupported Fabric environment")
        deps = metadata.get("_parsed_deps") if "_parsed_deps" in metadata else self.dependencies(metadata, label)
        self.add_mod(mod_id, version, source, digest, deps,
                     content, aliases, active=valid_id and environment in ("*", "client"))
        self.mods[-1].update(origin=label, nested=depth > 0, environment=environment, loader=loader_type)

    def archive_entries(self, infos, label):
        entries = defaultdict(list)
        for info in sorted(infos, key=lambda item: item.filename):
            if info.is_dir():
                continue
            if not relative_member(info.orig_filename):
                self.issue(label, "invalid archive entry path")
                continue
            entries[info.filename].append(info)
        for name, occurrences in entries.items():
            if len(occurrences) > 1:
                self.issue(label, f"duplicate archive entry {name}")
        return entries

    def read_archive(self, archive, infos, label, source, kind, metadata, content, depth):
        entries = self.archive_entries(infos, label)
        for name, occurrences in entries.items():
            if not resource_target(name):
                continue
            for info in occurrences:
                try:
                    self.record_content(content, name, info.file_size,
                                        lambda data: self.archive_member(archive, info, MAX_MEMBER, data))
                except InventoryLimit as error:
                    self.issue(label, f"{name}: {error}")
                except READ_ERRORS:
                    self.issue(label, f"unreadable archive entry {name}")
        if kind == "core":
            # The vanilla client archive does not contain a Fabric descriptor.
            if "version.json" in entries and len(entries["version.json"]) == 1:
                version_metadata = self.metadata(archive, entries["version.json"][0], label)
                version = version_metadata.get("id") if version_metadata is not None else None
                if version and version != self.spec["minecraft"]:
                    self.issue(label, "client version.json disagrees with configured Minecraft version")
            return
        descriptors = entries.get("fabric.mod.json", [])
        if len(descriptors) > 1:
            self.issue(label, "expected exactly one fabric.mod.json")
            return
        if len(descriptors) == 0:
            if self.read_toml_mod(archive, entries, label, metadata, depth):
                return
            if self.read_forge_legacy_mod(archive, entries, label, metadata):
                return
            self.issue(label, "expected exactly one fabric.mod.json")
            return
        parsed = self.metadata(archive, descriptors[0], label)
        if parsed is None:
            return
        metadata.update(parsed)
        if not isinstance(parsed.get("id"), str) or not MOD_ID.fullmatch(parsed["id"]):
            self.issue(label, "invalid Fabric mod ID")
        if not isinstance(parsed.get("version"), str) or not parsed["version"].strip():
            self.issue(label, "invalid Fabric mod version")
        nested = metadata.get("jars", [])
        if not isinstance(nested, list):
            self.issue(label, "invalid Fabric jars declaration")
            return
        seen = set()
        for declaration in nested:
            name = declaration.get("file") if isinstance(declaration, dict) else None
            if not isinstance(name, str) or not relative_member(name) or not name.endswith(".jar"):
                self.issue(label, "invalid nested JAR path")
                continue
            if name in seen or len(entries.get(name, [])) != 1:
                self.issue(label, f"missing or ambiguous nested JAR {name}")
                continue
            seen.add(name)
            nested_source = PurePosixPath(name).name
            nested_label = f"{label} > {nested_source}"
            if depth >= MAX_DEPTH:
                self.issue(nested_label, "nested JAR depth limit exceeded")
                continue
            try:
                with tempfile.TemporaryFile() as data:
                    digest, _ = self.archive_member(archive, entries[name][0], MAX_NESTED, data)
                    data.seek(0)
                    self.archive(data, nested_source, nested_label, "mod", PurePosixPath(name).stem, digest, depth + 1)
            except InventoryLimit as error:
                self.issue(nested_label, str(error))
            except READ_ERRORS:
                self.issue(nested_label, "unreadable nested JAR")

    def manifest_version(self, archive, entries):
        mf = entries.get("META-INF/MANIFEST.MF", [])
        if len(mf) != 1:
            return {}
        try:
            with io.BytesIO() as buf:
                self.archive_member(archive, mf[0], MAX_METADATA, buf)
                return parse_manifest_headers(buf.getvalue())
        except READ_ERRORS:
            return {}

    def read_toml_mod(self, archive, entries, label, metadata, depth):
        toml_key = (
            "META-INF/neoforge.mods.toml" if "META-INF/neoforge.mods.toml" in entries
            else "META-INF/mods.toml" if "META-INF/mods.toml" in entries
            else None
        )
        if toml_key is None or len(entries[toml_key]) != 1:
            return False
        headers = self.manifest_version(archive, entries)
        try:
            with io.BytesIO() as buf:
                self.archive_member(archive, entries[toml_key][0], MAX_METADATA, buf)
                doc = tomllib.loads(buf.getvalue().decode("utf-8-sig", errors="replace"))
        except (READ_ERRORS, tomllib.TOMLDecodeError, UnicodeDecodeError):
            self.issue(label, f"unreadable or invalid {toml_key}")
            return True
        mods_list = doc.get("mods")
        if not isinstance(mods_list, list) or not mods_list or not isinstance(mods_list[0], dict):
            self.issue(label, f"missing [[mods]] in {toml_key}")
            return True
        primary = mods_list[0]
        mod_id = normalize_forge_id(primary.get("modId"))
        raw_ver = str(primary.get("version") or "").strip()
        if not raw_ver or "${" in raw_ver:
            raw_ver = headers.get("Implementation-Version") or headers.get("Specification-Version") or "0.0.0"
        provides = [normalize_forge_id(m.get("modId")) for m in mods_list[1:] if isinstance(m, dict)]
        deps = []
        dep_tables = doc.get("dependencies")
        if isinstance(dep_tables, dict):
            for _, items in sorted(dep_tables.items()):
                if not isinstance(items, list):
                    continue
                for item in items:
                    if not isinstance(item, dict):
                        continue
                    dep_id = normalize_forge_id(item.get("modId"))
                    if not dep_id:
                        continue
                    dtype = str(item.get("type") or "").lower()
                    mandatory = item.get("mandatory")
                    is_req = dtype == "required" or (mandatory is True and dtype != "optional")
                    is_incompat = dtype in ("incompatible", "discouraged")
                    kind = "conflicts" if is_incompat else "depends" if is_req else "suggests"
                    vrange = str(item.get("versionRange") or "*").strip() or "*"
                    deps.append({"id": dep_id, "kind": kind, "range": vrange})
        metadata.update(
            _loader="neoforge" if "neoforge" in toml_key else "forge",
            id=mod_id or "",
            version=raw_ver,
            provides=[p for p in provides if p],
            _parsed_deps=deps,
        )
        # JarJar nested libraries in NeoForge / modern Forge
        jarjar = entries.get("META-INF/jarjar/metadata.json", [])
        if len(jarjar) == 1 and depth < MAX_DEPTH:
            jj = self.metadata(archive, jarjar[0], label)
            for item in (jj.get("jars") if isinstance(jj, dict) and isinstance(jj.get("jars"), list) else []):
                npath = item.get("path") if isinstance(item, dict) else None
                if isinstance(npath, str) and relative_member(npath) and npath.endswith(".jar") and len(entries.get(npath, [])) == 1:
                    nsrc = PurePosixPath(npath).name
                    nlabel = f"{label} > {nsrc}"
                    try:
                        with tempfile.TemporaryFile() as data:
                            digest, _ = self.archive_member(archive, entries[npath][0], MAX_NESTED, data)
                            data.seek(0)
                            self.archive(data, nsrc, nlabel, "mod", PurePosixPath(npath).stem, digest, depth + 1)
                    except (InventoryLimit, *READ_ERRORS) as err:
                        self.issue(nlabel, str(err))
        return True

    def read_forge_legacy_mod(self, archive, entries, label, metadata):
        mcmod = entries.get("mcmod.info", [])
        headers = self.manifest_version(archive, entries)
        has_coremod_header = any(k in headers for k in ("FMLCorePlugin", "FMLAT", "TweakClass"))
        if len(mcmod) != 1 and not has_coremod_header:
            return False
        records = []
        if len(mcmod) == 1:
            try:
                with io.BytesIO() as buf:
                    self.archive_member(archive, mcmod[0], MAX_METADATA, buf)
                    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", buf.getvalue().decode("utf-8-sig", errors="replace"))
                    cleaned = re.sub(r",\s*([\]}])", r"\1", cleaned)
                    parsed = json.loads(cleaned, strict=False)
                    if isinstance(parsed, list):
                        records = [r for r in parsed if isinstance(r, dict)]
                    elif isinstance(parsed, dict):
                        records = [r for r in parsed.get("modList", [parsed]) if isinstance(r, dict)]
            except (READ_ERRORS, ValueError):
                if not has_coremod_header:
                    self.issue(label, "unreadable or invalid mcmod.info")
                    return True
        primary = records[0] if records else {}
        mod_id = normalize_forge_id(primary.get("modid"))
        if not mod_id:
            stem = re.split(r"[-_][0-9]", PurePosixPath(label).stem)[0]
            mod_id = normalize_forge_id(stem) or "forge_coremod"
        raw_ver = str(primary.get("version") or "").strip()
        if not raw_ver or "${" in raw_ver:
            raw_ver = headers.get("Implementation-Version") or headers.get("Specification-Version") or "1.0"
        provides = [normalize_forge_id(r.get("modid")) for r in records[1:] if isinstance(r, dict)]
        dep_map = {}
        for rec in records:
            for req in (rec.get("requiredMods") or []):
                for token in str(req).split(";"):
                    token = token.strip()
                    if not token:
                        continue
                    body = token.split(":", 1)[1] if ":" in token and token.split(":", 1)[0] in ("required-after", "required-before", "after", "before") else token
                    did, vrange = (body.split("@", 1) if "@" in body else (body, "*"))
                    nid = normalize_forge_id(did)
                    if nid and nid not in ("forge", "fml", "minecraft", mod_id):
                        dep_map[nid] = {"id": nid, "kind": "depends", "range": vrange.strip() or "*"}
            if rec.get("useDependencyInformation"):
                for dep in (rec.get("dependencies") or []):
                    for token in str(dep).split(";"):
                        token = token.strip()
                        if not token:
                            continue
                        prefix = token.split(":", 1)[0] if ":" in token else ""
                        is_req = prefix.startswith("required")
                        body = token.split(":", 1)[1] if prefix in ("required-after", "required-before", "after", "before") else token
                        did, vrange = (body.split("@", 1) if "@" in body else (body, "*"))
                        nid = normalize_forge_id(did)
                        if nid and nid not in ("forge", "fml", "minecraft", mod_id):
                            if nid not in dep_map or is_req:
                                dep_map[nid] = {"id": nid, "kind": "depends" if is_req else "suggests", "range": vrange.strip() or "*"}
        metadata.update(
            _loader="forge",
            id=mod_id,
            version=raw_ver,
            provides=[p for p in provides if p and p != mod_id],
            _parsed_deps=sorted(dep_map.values(), key=lambda d: (d["kind"], d["id"])),
        )
        return True

    def file_archive(self, path, kind, configured_id=None):
        source = path.name
        try:
            description = "Modrinth bundle" if kind == "mrpack" else "JAR"
            if not path.is_file() or path.stat().st_size > MAX_ARCHIVE:
                raise InventoryLimit(f"{description} missing, not a regular file, or above the archive size limit")
            with path.open("rb") as stream:
                digest, _ = self.digest(stream, MAX_ARCHIVE)
                stream.seek(0)
                if kind == "mrpack":
                    self.bundle(stream, source, digest)
                else:
                    self.archive(stream, source, source, kind, configured_id or path.stem, digest)
        except InventoryLimit as error:
            self.issue(source, str(error))
        except OSError:
            self.issue(source, f"unreadable {description}")

    def bundle(self, stream, source, digest):
        bundle = {"source": source, "sha256": digest, "name": None, "version": None, "files": []}
        self.bundles.append(bundle)
        try:
            with self.open_archive(stream) as (archive, infos):
                entries = self.archive_entries(infos, source)
                indexes = entries.get("modrinth.index.json", [])
                if len(indexes) == 1:
                    index = self.metadata(archive, indexes[0], source)
                else:
                    self.issue(source, "expected exactly one modrinth.index.json")
                    index = None
                external = self.bundle_index(index, source, bundle) if index is not None else {}
                embedded = self.bundle_overrides(archive, entries, source, external)
                for path, row in external.items():
                    if row["status"] == "invalid" or row["env"].get("client") == "unsupported":
                        if row["status"] != "invalid":
                            row["status"] = "server-only"
                        continue
                    local = embedded.get(path)
                    if local is None:
                        self.issue(source, f"unresolved external file {path}")
                    elif local["status"] == "verified" and local["size"] == row["size"] and all(
                        local["hashes"].get(algorithm) == digest for algorithm, digest in row["hashes"].items()
                    ):
                        row["status"] = "verified"
                    else:
                        row["status"] = "mismatch"
                        self.issue(source, f"embedded file differs from external declaration {path}")
                bundle["files"] = sorted([*embedded.values(), *external.values()], key=lambda row: (row["path"], row["kind"]))
        except InventoryLimit as error:
            self.issue(source, str(error))
        except READ_ERRORS:
            self.issue(source, "unreadable Modrinth bundle")

    def bundle_index(self, index, source, bundle):
        if type(index.get("formatVersion")) is not int or index["formatVersion"] != 1 or index.get("game") != "minecraft":
            self.issue(source, "unsupported Modrinth index format or game")
            return {}
        for target, field in (("name", "name"), ("version", "versionId")):
            value = index.get(field)
            if isinstance(value, str) and value.strip():
                bundle[target] = value
            else:
                self.issue(source, f"invalid Modrinth {field}")
        declared = index.get("dependencies")
        expected = {"minecraft": self.spec["minecraft"], "fabric-loader": self.spec["loader"], "java": self.spec["java"]}
        if isinstance(declared, dict):
            for dependency in ("minecraft", "fabric-loader"):
                if dependency not in declared:
                    self.issue(source, f"missing Modrinth dependency {dependency}")
            for dependency, version in sorted(declared.items()):
                if dependency not in expected:
                    self.issue(source, f"unsupported Modrinth dependency {dependency}")
                elif not isinstance(version, str) or version != expected[dependency]:
                    self.issue(source, f"Modrinth dependency {dependency} differs from configured {expected[dependency]}")
        else:
            self.issue(source, "invalid Modrinth dependencies")
        files = index.get("files")
        if not isinstance(files, list):
            self.issue(source, "invalid Modrinth files list")
            return {}
        external = {}
        for entry in files:
            path = entry.get("path") if isinstance(entry, dict) else None
            if not isinstance(path, str) or not relative_member(path):
                self.issue(source, "invalid Modrinth file path")
                continue
            if path in external:
                self.issue(source, f"duplicate Modrinth file path {path}")
                external[path]["status"] = "invalid"
                continue
            hashes = entry.get("hashes")
            checked_hashes = {
                algorithm: hashes[algorithm].lower() for algorithm, pattern in MODRINTH_HASHES.items()
                if isinstance(hashes, dict) and isinstance(hashes.get(algorithm), str) and pattern.fullmatch(hashes[algorithm])
            }
            downloads = entry.get("downloads")
            checked_downloads = [url for url in downloads if isinstance(url, str) and url.startswith("https://")] if isinstance(downloads, list) else []
            env = entry.get("env", {})
            checked_env = {
                side: status for side, status in env.items()
                if side in ("client", "server") and status in ("required", "optional", "unsupported")
            } if isinstance(env, dict) else {}
            size = entry.get("fileSize")
            valid_size = type(size) is int and size >= 0
            valid = (
                valid_size and len(checked_hashes) == len(MODRINTH_HASHES)
                and isinstance(downloads, list) and len(checked_downloads) == len(downloads) and bool(downloads)
                and isinstance(env, dict) and len(checked_env) == len(env)
            )
            if not valid:
                self.issue(source, f"invalid Modrinth file declaration {path}")
            external[path] = {
                "path": path, "kind": "external", "size": size if valid_size else None,
                "hashes": checked_hashes, "downloads": checked_downloads, "env": checked_env,
                "status": "unresolved" if valid else "invalid",
            }
        return external

    def bundle_overrides(self, archive, entries, source, external):
        effective = {}
        for layer in ("overrides", "client-overrides"):
            prefix = f"{layer}/"
            for name, records in entries.items():
                if name.startswith(prefix):
                    path = name[len(prefix):]
                    effective[path] = layer, records
        embedded = {}
        for path, (layer, records) in sorted(effective.items()):
            row = {"path": path, "kind": "embedded", "layer": layer, "status": "invalid", "size": None, "hashes": {}}
            embedded[path] = row
            if len(records) != 1:
                continue
            mod = path.startswith("mods/") and path.lower().endswith(".jar")
            hashers = [hashlib.new(algorithm) for algorithm in MODRINTH_HASHES] if path in external else []
            try:
                if mod:
                    with tempfile.TemporaryFile() as data:
                        digest, size = self.archive_member(archive, records[0], MAX_NESTED, data, hashers)
                        data.seek(0)
                        mod_path = PurePosixPath(path)
                        self.archive(data, mod_path.name, f"{source} > {path}", "mod", mod_path.stem, digest)
                else:
                    digest, size = self.archive_member(archive, records[0], MAX_MEMBER, extra_hashes=hashers)
                row.update(status="verified", size=size, hashes={"sha256": digest, **{
                    hasher.name: hasher.hexdigest() for hasher in hashers
                }})
            except InventoryLimit as error:
                self.issue(source, f"{path}: {error}")
            except READ_ERRORS:
                self.issue(source, f"unreadable Modrinth override {path}")
        return embedded

    def loose_files(self, root, mod_id):
        source = root.name
        if not root.is_dir():
            self.issue(source, "missing or unreadable resource root")
            return
        content = []
        for tree in ("assets", "data"):
            base = root / tree
            if base.is_symlink():
                self.issue(source, f"skipped symbolic link {tree}")
                continue
            if not base.exists():
                continue
            if not base.is_dir():
                self.issue(source, f"expected a {tree} directory")
                continue
            for dirname, dirs, files in os.walk(base, onerror=lambda _: self.issue(source, f"unreadable {tree} directory")):
                directory = Path(dirname)
                dirs.sort()
                for name in dirs[:]:
                    if (directory / name).is_symlink():
                        dirs.remove(name)
                        self.issue(source, f"skipped symbolic link {(directory / name).relative_to(root).as_posix()}")
                for name in sorted(files):
                    path = directory / name
                    target = path.relative_to(root).as_posix()
                    if not resource_target(target):
                        self.issue(source, "invalid resource path")
                        continue
                    self.entries_used += 1
                    if self.entries_used > MAX_MEMBERS:
                        self.issue(source, "resource entry count limit exceeded")
                        break
                    try:
                        if path.is_symlink() or not path.is_file():
                            self.issue(source, f"skipped non-regular resource {target}")
                            continue
                        size_hint = path.stat().st_size
                        if size_hint > MAX_MEMBER:
                            raise InventoryLimit("member size limit exceeded")
                        with path.open("rb") as stream:
                            self.record_content(content, target, size_hint,
                                                lambda data: self.digest(stream, MAX_MEMBER, data))
                    except InventoryLimit as error:
                        self.issue(source, f"{target}: {error}")
                    except OSError:
                        self.issue(source, f"unreadable resource {target}")
                if self.entries_used > MAX_MEMBERS:
                    break
        content.sort(key=lambda item: item["target"])
        receipt = json.dumps(content, ensure_ascii=True, separators=(",", ":")).encode()
        self.add_mod(mod_id or source, None, source, hashlib.sha256(receipt).hexdigest(),
                     [], content, active=False)

    def scan_source(self, spec):
        path = Path(spec["path"])
        kind = spec["kind"]
        if kind == "resources":
            self.loose_files(path, spec.get("id"))
        elif kind == "curseforge":
            self.curseforge_pack(path)
        elif kind == "directory":
            try:
                jars = sorted(path.iterdir(), key=lambda item: item.name)
            except OSError:
                self.issue(path.name, "missing or unreadable mods directory")
                return
            for jar in jars:
                if jar.suffix.lower() == ".jar" and not jar.is_dir():
                    self.file_archive(jar, "mod")
        else:
            self.file_archive(path, kind, spec.get("id"))

    def curseforge_pack(self, root):
        manifest_path = root / "manifest.json"
        if not manifest_path.is_file():
            self.issue(root.name, "missing CurseForge manifest.json")
            return
        try:
            raw = manifest_path.read_bytes()
            digest = hashlib.sha256(raw).hexdigest()
            manifest = json.loads(raw.decode("utf-8"))
        except (OSError, ValueError):
            self.issue(root.name, "unreadable CurseForge manifest.json")
            return
        bundle = {
            "source": manifest_path.name,
            "sha256": digest,
            "name": manifest.get("name") or root.name,
            "version": manifest.get("version") or "unknown",
            "files": [],
        }
        self.bundles.append(bundle)
        mods_dir = root / "mods"
        resolved_path = root / "resolved-manifest.json"
        if resolved_path.is_file():
            try:
                resolved = json.loads(resolved_path.read_text(encoding="utf-8"))
                for entry in resolved.get("files", []):
                    fname = entry.get("fileName") or f"{entry.get('projectID')}.jar"
                    local_jar = mods_dir / fname
                    bundle["files"].append({
                        "path": f"mods/{fname}",
                        "kind": "curseforge",
                        "size": entry.get("fileLength"),
                        "status": "verified" if local_jar.is_file() else "unresolved",
                    })
            except (OSError, ValueError):
                pass
        if mods_dir.is_dir():
            for jar in sorted(mods_dir.iterdir(), key=lambda item: item.name):
                if jar.suffix.lower() == ".jar" and not jar.is_dir():
                    self.file_archive(jar, "mod")
        overrides_res = root / "overrides/resources"
        if overrides_res.is_dir():
            self.loose_files(overrides_res, f"{spec_slug(bundle['name'])}_overrides")

    def finish(self):
        self.candidates["minecraft"] = [self.spec["minecraft"]]
        loader_ver = str(self.spec["loader"])
        self.candidates["fabricloader"] = [loader_ver]
        self.candidates["forge"] = [loader_ver.removeprefix("forge-")]
        self.candidates["fml"] = [loader_ver.removeprefix("forge-")]
        self.candidates["neoforge"] = [loader_ver.removeprefix("neoforge-")]
        self.candidates["java"] = [self.spec["java"]]
        by_id = defaultdict(list)
        by_target = defaultdict(list)
        for mod in self.mods:
            by_id[mod["id"]].append(mod)
            for item in mod["content"]:
                by_target[item["target"]].append((mod["id"], mod["source"], item["sha256"]))
            self.resolve_dependencies(mod)
        # The loader can select one of several bundled library versions. Keep
        # every record and parent chain without counting icons as separate conflicts.
        alternatives = set()
        for mod_id, copies in by_id.items():
            if len(copies) < 2:
                continue
            sources = sorted(m.get("origin", m["source"]) for m in copies)
            if all(m.get("nested") for m in copies):
                alternatives.add(mod_id)
                self.nested_candidates.append({"id": mod_id, "sources": sources})
            else:
                self.issue(mod_id, f"duplicate mod ID in {', '.join(sources)}")
        for target, owners in by_target.items():
            if len(owners) > 1:
                if len({owner[0] for owner in owners}) == 1 and owners[0][0] in alternatives:
                    continue
                names = ", ".join(f"{mod_id} ({source})" for mod_id, source, _ in sorted(owners))
                collision = "identical" if len({digest for _, _, digest in owners}) == 1 else "different"
                if all((target, digest) in self.mergeable_tags for _, _, digest in owners):
                    self.overlaps.append(f"{target}: data tag merge candidate ({collision} bytes) in {names}")
                else:
                    self.issue(target, f"content collision ({collision} bytes) in {names}")
        self.mods.sort(key=lambda mod: (mod["id"], mod["source"], mod["sha256"]))
        return {"id": self.spec["id"], "mods": self.mods, "issues": sorted(self.issues),
                "overlaps": sorted(self.overlaps), "bundles": self.bundles,
                "nestedCandidates": self.nested_candidates}

    def resolve_dependencies(self, mod):
        use_maven = mod.get("loader") in ("forge", "neoforge")
        matcher = maven_matches if use_maven else matches
        for dep in mod["dependencies"]:
            versions = self.candidates[dep["id"]]
            negative = dep["kind"] in ("breaks", "conflicts")
            if not versions:
                status = "satisfied" if negative else "missing"
            else:
                results = {matcher(version, dep["range"]) for version in versions}
                if None in results or len(results) > 1:
                    status = "unknown"
                else:
                    status = "satisfied" if (True in results) != negative else "incompatible"
            dep["status"] = status
            if status != "satisfied" and (dep["kind"] in ("depends", "recommends", "breaks", "conflicts")):
                self.issue(mod["id"], f"{dep['kind']} {dep['id']}: {status}")


def spec_slug(name):
    cleaned = re.sub(r"[^a-z0-9_]+", "_", str(name or "pack").lower()).strip("_")
    return cleaned if cleaned and cleaned[0].isalpha() else f"pack_{cleaned or 'overrides'}"


def scan(payload):
    result = []
    for spec in sorted(payload["packs"], key=lambda item: item["id"]):
        inventory = Inventory(spec)
        for source in sorted(spec["sources"], key=lambda item: (item["kind"], item["path"], item.get("id", ""))):
            inventory.scan_source(source)
        result.append(inventory.finish())
    return {"packs": result}


if __name__ == "__main__":
    json.dump(scan(json.load(sys.stdin)), sys.stdout, ensure_ascii=True, separators=(",", ":"))
    sys.stdout.write("\n")

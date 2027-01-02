// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Built-in NeoForge 1.20.4 pack builds: provision a compile classpath from the
// NeoForge server installer, then plain javac + jar. No build plugins.
//
//   node scripts/neoforge-build.mjs <pack-id> [...more pack ids]
//
// Layout: packs/<dir>/src/{main,fabric,neoforge}/java + src/main/resources,
// excluding fabric.mod.json from the NeoForge jar. Both loaders may coexist:
// the Fabric build stays on fabric-loom, this script never touches it.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NEOFORGE_VERSION = process.env.NEOFORGE_VERSION || '20.4.253';
const MC_VERSION = '1.20.4';
const JAVA_RELEASE = 17;
const cache = process.env.NEOFORGE_CACHE || join(repoRoot, 'work', 'neoforge-classpath', NEOFORGE_VERSION);
const home = process.env.JAVA_HOME || '';

function java(bin, args, cwd = repoRoot) {
    const exe = home ? join(home, 'bin', bin) : bin;
    const result = spawnSync(exe, args, {cwd, stdio: 'inherit'});
    if (result.status !== 0) throw Error(`${bin} ${args.join(' ')} failed (${result.status})`);
}

function provision() {
    const marker = join(cache, 'provisioned.json');
    if (existsSync(marker)) return JSON.parse(readFileSync(marker));
    mkdirSync(cache, {recursive: true});
    const installerUrl = `https://maven.neoforged.net/releases/net/neoforged/neoforge/${NEOFORGE_VERSION}/neoforge-${NEOFORGE_VERSION}-installer.jar`;
    const installer = join(cache, 'installer.jar');
    const download = spawnSync('curl', ['-sfL', '-o', installer, installerUrl], {stdio: 'inherit'});
    if (download.status !== 0 || !existsSync(installer)) throw Error(`Installer download failed: ${installerUrl}`);
    java('java', ['-jar', installer, '--install-server', cache]);
    const libs = join(cache, 'libraries');

    // The installer's jars are RUNTIME jars (vanilla access levels, several
    // naming variants). The compile jar is the mapped server jar access-widened
    // with NeoForge's own AT list (the userdev pipeline's recompile equivalent).
    const serverDir = join(libs, 'net/minecraft/server');
    const serverJar = (function find(dir) {
        for (const entry of readdirSync(dir, {withFileTypes: true})) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) { const hit = find(full); if (hit) return hit; }
            else if (entry.name.endsWith('-srg.jar')) return full;
        }
        return null;
    })(serverDir);
    if (!serverJar) throw Error('Mapped server jar not found after install');

    const atList = join(cache, 'ats', 'accesstransformer.cfg');
    mkdirSync(join(cache, 'ats'), {recursive: true});
    const userdevUrl = `https://maven.neoforged.net/releases/net/neoforged/neoforge/${NEOFORGE_VERSION}/neoforge-${NEOFORGE_VERSION}-userdev.jar`;
    const userdev = join(cache, 'userdev.jar');
    const ud = spawnSync('curl', ['-sfL', '-o', userdev, userdevUrl], {stdio: 'inherit'});
    if (ud.status !== 0 || !existsSync(userdev)) throw Error('Userdev download failed');
    const extract = spawnSync('unzip', ['-p', userdev, 'ats/accesstransformer.cfg'], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
    if (extract.status !== 0) throw Error('Userdev AT list missing');
    writeFileSync(atList, extract.stdout);

    const atJar = join(libs, `net/neoforged/accesstransformers/${NEOFORGE_VERSION.startsWith('20.4') ? '' : ''}`) ;
    // locate the accesstransformers library wherever the installer placed it
    function findLib(dir, name) {
        for (const entry of readdirSync(dir, {withFileTypes: true})) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) { const hit = findLib(full, name); if (hit) return hit; }
            else if (entry.name === name) return full;
        }
        return null;
    }
    const atLib = findLib(libs, 'accesstransformers-10.0.1.jar');
    const slf4j = findLib(libs, 'slf4j-api-2.0.9.jar') || findLib(libs, 'slf4j-api-2.0.13.jar') || findLib(libs, 'slf4j-api-2.0.11.jar') || findLib(libs, 'slf4j-api-2.0.7.jar');
    if (!atLib) throw Error('accesstransformers library missing');
    const asmTree = findLib(libs, 'asm-tree-9.8.jar');
    const asm = findLib(libs, 'asm-9.8.jar');
    const antlr = findLib(libs, 'antlr4-runtime-4.13.1.jar');

    const toolOut = join(cache, 'tools/classes');
    mkdirSync(toolOut, {recursive: true});
    const toolSrc = join(repoRoot, 'scripts', 'neoforge-tools', 'ApplyAT.java');
    java('javac', ['-cp', [atLib, slf4j, asmTree, asm, antlr].filter(Boolean).join(':'), '-d', toolOut, toolSrc]);
    const atApplied = join(cache, 'minecraft-1.20.4-at.jar');
    java('java', ['-cp', [toolOut, atLib, slf4j, asmTree, asm, antlr].filter(Boolean).join(':'), 'ApplyAT', serverJar, atList, atApplied]);

    const pick = suffix => (function find(dir) {
        for (const entry of readdirSync(dir, {withFileTypes: true})) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) { const hit = find(full); if (hit) return hit; }
            else if (entry.name.endsWith(suffix)) return full;
        }
        return null;
    })(libs);
    const universal = pick('neoforge-20.4.253-universal.jar');
    const loader = pick('fancymodloader-loader-2.0.17.jar') || pick('loader-2.0.17.jar');
    const spi = pick('fancymodloader-spi-2.0.17.jar') || pick('spi-2.0.17.jar');
    if (!universal || !loader) throw Error('NeoForge universal/loader jars missing');

    // Compile classpath: AT-widened mapped server jar + NeoForge universal +
    // FML + every support library, excluding the colliding vanilla/merged jars.
    const classpath = [atApplied, universal, loader, spi].filter(Boolean);
    const walk = dir => {
        for (const entry of readdirSync(dir, {withFileTypes: true})) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (full.endsWith('.jar')
                && !full.includes('/net/minecraft/server/')
                && !full.includes('neoforge-20.4.253-server.jar')
                && !classpath.includes(full)) classpath.push(full);
        }
    };
    walk(libs);
    const doc = {version: NEOFORGE_VERSION, mc: MC_VERSION, classpath};
    writeFileSync(marker, JSON.stringify(doc, null, 2));
    return doc;
}

function sha(file) { return createHash('sha256').update(readFileSync(file)).digest('hex'); }

function buildPack(packId, provisioned) {
    const packRoot = join(repoRoot, 'packs', packId.replaceAll('_', '-'));
    const mainJava = join(packRoot, 'src/main/java');
    const loaderJava = join(packRoot, 'src/neoforge/java');
    const resources = join(packRoot, 'src/main/resources');
    if (!existsSync(mainJava)) throw Error(`No main source tree for ${packId}`);
    const out = join(packRoot, 'build-neoforge/classes');
    const jarDir = join(packRoot, 'build-neoforge/libs');
    rmSync(out, {recursive: true, force: true});
    mkdirSync(out, {recursive: true});
    mkdirSync(jarDir, {recursive: true});

    const sources = [];
    const walk = dir => {
        for (const entry of readdirSync(dir, {withFileTypes: true})) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.java')) sources.push(full);
        }
    };
    walk(mainJava);
    if (existsSync(loaderJava)) walk(loaderJava);

    java('javac', [
        '--release', String(JAVA_RELEASE),
        '-cp', provisioned.classpath.join(':'),
        '-d', out, ...sources,
    ]);

    const modId = packId;
    const manifest = [
        'Manifest-Version: 1.0',
        `Implementation-Version: 0.1.0`,
        '',
    ].join('\n');
    writeFileSync(join(out, 'manifest.mf'), manifest);

    // Package: our classes + resources; never Fabric-only metadata or NeoForge's own classes.
    const jarArgs = ['--create', '--file', join(jarDir, `${packId}-neoforge-0.1.0.jar`), '--manifest', join(out, 'manifest.mf'), '-C', out, '.'];
    const stage = join(packRoot, 'build-neoforge/resources');
    rmSync(stage, {recursive: true, force: true});
    mkdirSync(stage, {recursive: true});
    if (existsSync(resources)) {
        spawnSync('cp', ['-R', join(resources, '.') + '/.', stage], {stdio: 'inherit'});
        rmSync(join(stage, 'fabric.mod.json'), {force: true});
    }
    const loaderResources = join(packRoot, 'src/neoforge/resources');
    if (existsSync(loaderResources)) {
        spawnSync('cp', ['-R', join(loaderResources, '.') + '/.', stage], {stdio: 'inherit'});
    }
    jarArgs.push('-C', stage, '.');
    java('jar', jarArgs.filter(a => a !== ''));
    const jarPath = join(jarDir, `${packId}-neoforge-0.1.0.jar`);
    console.log(`${packId}: ${jarPath} (${sha(jarPath).slice(0, 16)}…)`);
}

const packs = process.argv.slice(2);
if (!packs.length) throw Error('usage: node scripts/neoforge-build.mjs <pack-id> [...]');
const provisioned = provision();
for (const packId of packs) buildPack(packId, provisioned);

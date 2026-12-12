#!/usr/bin/env python3
"""Run named commands over a prepared dojo's loopback RCON tunnel."""
import argparse
import json
from pathlib import Path
import socket
import struct


def receive_exact(connection, size):
    data = bytearray()
    while len(data) < size:
        part = connection.recv(size - len(data))
        if not part:
            raise EOFError("RCON connection closed")
        data.extend(part)
    return data


def send(connection, request, kind, body):
    packet = struct.pack("<ii", request, kind) + body.encode() + b"\0\0"
    connection.sendall(struct.pack("<i", len(packet)) + packet)


def read(connection):
    size, = struct.unpack("<i", receive_exact(connection, 4))
    if size < 10 or size > 1048576:
        raise ValueError(f"Invalid RCON packet size {size}")
    packet = receive_exact(connection, size)
    request, kind = struct.unpack_from("<ii", packet)
    return request, kind, packet[8:-2].decode(errors="replace")


def run(directory, commands):
    run_info = json.loads((directory / "run.json").read_text())
    if run_info["profile"] != "Seven Kettles Dojo":
        raise ValueError("Expected a prepared Seven Kettles Dojo directory")
    properties = dict(line.split("=", 1) for line in
                      (directory / "server" / "server.properties").read_text().splitlines()
                      if "=" in line and not line.startswith("#"))
    with socket.create_connection(("127.0.0.1", run_info["rconPort"]), timeout=15) as conn:
        send(conn, 1, 3, properties["rcon.password"])
        request, kind, _ = read(conn)
        if request != 1 or kind != 2:
            raise RuntimeError("RCON authentication failed")
        for request, command in enumerate(commands, 2):
            send(conn, request, 2, command)
            got, _, response = read(conn)
            if got != request:
                raise RuntimeError("Unexpected RCON response")
            yield response


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("command", nargs="+")
    args = parser.parse_args()
    for reply in run(args.run, args.command):
        print(reply)

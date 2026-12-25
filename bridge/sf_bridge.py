#!/usr/bin/env python3
"""Chess Study desktop engine bridge.

Runs a native UCI engine (Stockfish 19) and exposes it to the Chess Study app
over a local WebSocket, so desktop analysis runs at full native speed.

    pip install websockets
    python sf_bridge.py --engine /path/to/stockfish            # default port 8765

Then in the app: Settings > Engine > "Native Stockfish 19 on this desktop".
Only connections from this computer are accepted (binds to 127.0.0.1), and only from the
Chess Study app: other websites open in your browser are refused. If you host the app
somewhere else, name its address:  --origin https://you.github.io
"""
import argparse, asyncio, shutil, sys

try:
    import websockets
except ImportError:
    sys.exit("Missing dependency: pip install websockets")


# Where the app is served from: the published site, and `npm run dev` / `npm run preview`.
APP_ORIGINS = ["https://834570n.github.io"] + [
    f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 4173)]


async def handle(ws, engine_path, threads, hash_mb):
    proc = await asyncio.create_subprocess_exec(
        engine_path, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)
    # Apply desktop-friendly defaults once 'uci' has been sent by the app.
    sent_defaults = False

    async def engine_to_ws():
        while True:
            line = await proc.stdout.readline()
            if not line:
                break
            await ws.send(line.decode(errors="replace").rstrip("\r\n"))

    reader = asyncio.create_task(engine_to_ws())
    try:
        async for msg in ws:
            for cmd in str(msg).splitlines():
                proc.stdin.write((cmd + "\n").encode())
                if cmd.strip() == "isready" and not sent_defaults:
                    proc.stdin.write(f"setoption name Threads value {threads}\n".encode())
                    proc.stdin.write(f"setoption name Hash value {hash_mb}\n".encode())
                    sent_defaults = True
            await proc.stdin.drain()
    finally:
        reader.cancel()
        try:
            proc.stdin.write(b"quit\n")
            await proc.stdin.drain()
        except Exception:
            pass
        try:
            await asyncio.wait_for(proc.wait(), 2)
        except asyncio.TimeoutError:
            proc.kill()


async def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--engine", default=shutil.which("stockfish") or "stockfish", help="path to the Stockfish binary")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--hash", type=int, default=512, help="hash table size in MB")
    ap.add_argument("--origin", action="append", default=[], metavar="URL",
                    help="also accept the app from this address, such as https://you.github.io (repeatable)")
    a = ap.parse_args()
    # None: programs that are not a browser send no origin.
    origins = [*APP_ORIGINS, *(o.rstrip("/") for o in a.origin), None]
    if not shutil.which(a.engine):
        sys.exit(f"Engine not found: {a.engine}  (download Stockfish 19 from https://stockfishchess.org/download/)")
    async with websockets.serve(lambda ws: handle(ws, a.engine, a.threads, a.hash), "127.0.0.1", a.port, max_size=None, origins=origins):
        print(f"Engine bridge ready on ws://localhost:{a.port}  ({a.engine}, {a.threads} threads, {a.hash} MB hash)")
        await asyncio.Future()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass

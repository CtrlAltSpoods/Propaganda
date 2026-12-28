"""Makes the fixtures for tests/bsp-lzma.test.ts. Needs only Python 3.

    npx tsx tools/sample-bsp.ts
    python tests/fixtures/compress-bsp.py

sample-hall-lzma.bsp  tools/sample-bsp.ts's map with its tables LZMA-compressed
                      the way the engine's own tools store them.
lzma-streams.json     raw LZMA streams with different settings, and the SHA-256
                      of what each unpacks to.
"""
import base64, hashlib, json, lzma, os, random, struct

HERE = os.path.dirname(os.path.abspath(__file__))
HEADER = 8 + 64 * 16 + 4


def pack(data, lc=3, lp=0, pb=2):
    """'LZMA', unpacked size, packed size, 5 property bytes, stream."""
    filters = [{"id": lzma.FILTER_LZMA1, "lc": lc, "lp": lp, "pb": pb, "dict_size": 1 << 16}]
    alone = lzma.compress(data, format=lzma.FORMAT_ALONE, filters=filters)
    props, stream = alone[:5], alone[13:]
    return b"LZMA" + struct.pack("<II", len(data), len(stream)) + props + stream


def compress_bsp(src):
    lumps = [struct.unpack_from("<iii4s", src, 8 + i * 16) for i in range(64)]
    out = bytearray(src[:HEADER])
    for i, (offset, length, version, _) in enumerate(lumps):
        if length == 0:
            continue
        data = src[offset:offset + length]
        unpacked = 0
        if i == 35:
            # The game table stays as it is; each entry is compressed alone, and a
            # last empty entry marks where the final one ends.
            count = struct.unpack_from("<i", data, 0)[0]
            entries = [struct.unpack_from("<iHHii", data, 4 + k * 16) for k in range(count)]
            head_size = 4 + (count + 1) * 16
            at = len(out) + head_size
            head, body = struct.pack("<i", count + 1), b""
            for ident, flags, ver, eoffset, elength in entries:
                packed = pack(src[eoffset:eoffset + elength])
                head += struct.pack("<iHHii", ident, flags | 1, ver, at + len(body), elength)
                body += packed
            head += struct.pack("<iHHii", 0, 0, 0, at + len(body), 0)
            data = head + body
        else:
            unpacked = length
            data = pack(data)
        struct.pack_into("<iiiI", out, 8 + i * 16, len(out), len(data), version, unpacked)
        out += data + b"\0" * (-len(data) % 4)
    return bytes(out)


with open(os.path.join(HERE, "..", "..", "test-output", "sample-hall.bsp"), "rb") as f:
    hall = f.read()
with open(os.path.join(HERE, "sample-hall-lzma.bsp"), "wb") as f:
    f.write(compress_bsp(hall))

rng = random.Random(7)
words = [b"chair", b"barrel", b"crate", b"lamp", b"turnip", b"desk", b"sofa", b" ", b"\n", b"_01"]
samples = {
    "text": b"".join(rng.choice(words) for _ in range(6000)),
    "noise": bytes(rng.randrange(256) for _ in range(3000)),
    "zeros": b"\0" * 300000,
    "floats": b"".join(struct.pack("<fff", (i % 37) * 16.0, (i // 37) * 8.0, 64.0) for i in range(4000)),
    "one": b"x",
}
cases = []
for name, data in samples.items():
    for lc, lp, pb in [(3, 0, 2), (0, 2, 2), (4, 0, 0), (1, 3, 4)]:
        packed = pack(data, lc, lp, pb)
        cases.append({
            "name": f"{name} lc{lc} lp{lp} pb{pb}", "size": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "lump": base64.b64encode(packed).decode(),
        })
with open(os.path.join(HERE, "lzma-streams.json"), "w", newline="\n") as f:
    json.dump(cases, f, indent=1)
    f.write("\n")
print("wrote", len(cases), "streams and a", len(compress_bsp(hall)), "byte map from", len(hall))

"""Genera los iconos PNG de la PWA solo con la biblioteca estándar.

Dibuja el peón del juego (mismas proporciones que src/pieces.ts) sobre un
fondo redondeado. Uso:  python scripts/make_icons.py
"""
import struct
import zlib
from pathlib import Path

BG = (0x1D, 0x2A, 0x2F)
SQ = (0x6F, 0x8F, 0x88)
PIECE = (0xFB, 0xF6, 0xEA)
OUT = Path(__file__).resolve().parent.parent / "public" / "icons"


def inside_pawn(x: float, y: float) -> bool:
    """Coordenadas en el viewBox 0-100 de las piezas."""
    if 19 <= x <= 81 and 79 <= y <= 90:  # base
        return True
    if 60 <= y <= 79:  # cuerpo trapecio: 41..59 arriba, 33..67 abajo
        t = (y - 60) / 19
        return 41 - 8 * t <= x <= 59 + 8 * t
    if 55 <= y <= 62 and 37 <= x <= 63:  # collar
        return True
    return (x - 50) ** 2 + (y - 42) ** 2 <= 12**2  # cabeza


def pixel(px: float, py: float, size: int, maskable: bool, badge: bool = False) -> tuple:
    u, v = px / size, py / size
    if badge:  # silueta blanca sobre nada: Android la tiñe en la barra de estado
        return (255, 255, 255, 255 if inside_pawn(u * 84 + 8, v * 84 + 18 - 8) else 0)
    # Fondo: en "maskable" llena todo; si no, cuadrado redondeado.
    r = 0.0 if maskable else 0.18
    dx = max(abs(u - 0.5) - (0.5 - r), 0)
    dy = max(abs(v - 0.5) - (0.5 - r), 0)
    if dx * dx + dy * dy > r * r:
        return (0, 0, 0, 0)
    # Casilla clara detrás de la pieza; la pieza ocupa el 60% (zona segura).
    scale = 0.60 if maskable else 0.74
    off = (1 - scale) / 2
    x = (u - off) / scale * 100
    y = (v - off) / scale * 100
    if inside_pawn(x, y):
        return PIECE + (255,)
    if 0 <= x <= 100 and 0 <= y <= 100 and (x - 50) ** 2 + (y - 52) ** 2 <= 50**2:
        return SQ + (255,)
    return BG + (255,)


def png(size: int, maskable: bool, badge: bool = False) -> bytes:
    ss = 3  # supermuestreo para suavizar bordes
    rows = []
    for j in range(size):
        row = bytearray([0])
        for i in range(size):
            acc = [0, 0, 0, 0]
            for a in range(ss):
                for b in range(ss):
                    p = pixel(i + (a + 0.5) / ss, j + (b + 0.5) / ss, size, maskable, badge)
                    for k in range(4):
                        acc[k] += p[k]
            row += bytes(c // (ss * ss) for c in acc)
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for size, maskable, name in [(192, False, "icon-192.png"), (512, False, "icon-512.png"), (512, True, "maskable-512.png")]:
        (OUT / name).write_bytes(png(size, maskable))
        print("escrito", name)
    (OUT / "badge-96.png").write_bytes(png(96, False, badge=True))
    print("escrito badge-96.png")

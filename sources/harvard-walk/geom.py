# Triangulation helpers copied from the Utrecht walk prep.
# ---- triangulation ---------------------------------------------------------------
def area2(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
def inside_tri(p, a, b, c):
    d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1])
    d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1])
    d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1])
    return not ((d1 < 0 or d2 < 0 or d3 < 0) and (d1 > 0 or d2 > 0 or d3 > 0))
def earcut(idx, P):
    """idx: polygon vertex indices (CCW in 2D P); returns triangles of indices."""
    idx = idx[:]; out = []; guard = 0
    while len(idx) > 3 and guard < 10000:
        guard += 1; n = len(idx); found = False
        for i in range(n):
            a, b, c = idx[i - 1], idx[i], idx[(i + 1) % n]
            A, B, C = P[a], P[b], P[c]
            if (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) <= 1e-12: continue
            if any(inside_tri(P[k], A, B, C) for k in idx if k not in (a, b, c) and P[k] not in (A, B, C)): continue
            out.append((a, b, c)); idx.pop(i); found = True; break
        if not found: break
    if len(idx) == 3: out.append(tuple(idx))
    return out
def tri_surface(rings, V):
    """rings: [outer, *holes] of vertex ids; V: id -> (x, y, z). Triangulates in the best-fit plane."""
    o = rings[0]; nx = ny = nz = 0
    for i in range(len(o)):
        a, b = V[o[i]], V[o[(i + 1) % len(o)]]
        nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1])
    ax = max(range(3), key=lambda k: abs((nx, ny, nz)[k]))
    u, v = [(1, 2), (2, 0), (0, 1)][ax]; sgn = 1 if (nx, ny, nz)[ax] > 0 else -1
    P = {k: (V[k][u], V[k][v] * sgn) for r in rings for k in r}
    outer = o[:]
    if area2([P[k] for k in outer]) < 0: outer.reverse()
    # bridge holes into the outer ring (rightmost hole vertex to the nearest outer vertex right of it)
    for h in rings[1:]:
        h = h[:]
        if area2([P[k] for k in h]) > 0: h.reverse()
        m = max(range(len(h)), key=lambda i: P[h[i]][0]); hm = P[h[m]]
        cand = [i for i in range(len(outer)) if P[outer[i]][0] >= hm[0]] or list(range(len(outer)))
        j = min(cand, key=lambda i: (P[outer[i]][0] - hm[0]) ** 2 + (P[outer[i]][1] - hm[1]) ** 2)
        hh = h[m:] + h[:m]
        outer = outer[:j + 1] + hh + [hh[0], outer[j]] + outer[j + 1:]
    # duplicate ids from bridging: give them their own index so the clipper sees distinct vertices
    keys = []; P2 = []
    for k in outer: keys.append(k); P2.append(P[k])
    tris = earcut(list(range(len(keys))), P2)
    return [(keys[a], keys[b], keys[c]) for a, b, c in tris]


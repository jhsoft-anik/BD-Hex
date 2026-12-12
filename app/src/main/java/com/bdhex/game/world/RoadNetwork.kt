package com.bdhex.game.world

import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * P2 road network: district towns connected by highways.
 *
 * Graph = minimum spanning tree over the 64 district centres plus each
 * district's single nearest neighbour link (for loops). Each edge is a
 * terrain-hugging ribbon sampled every 10m; where a road crosses a
 * river the profile is lifted to a flat bridge deck with concrete
 * pillars. One sampled profile drives both the mesh and
 * [surfaceHeightAt] (used for car height on roads and bridges).
 *
 * Segments inside the P1 city (radius 280m) or within 60m of a town
 * centre are skipped so ribbons start/end at the urban edge.
 */
object RoadNetwork {

  private const val SAMPLE_STEP = 10f
  private const val CITY_SKIP = 280f
  private const val TOWN_SKIP = 60f
  private val ACROSS = floatArrayOf(-4.5f, -1.9f, 0f, 1.9f, 4.5f)

  private data class Pt(val x: Float, val z: Float)

  private class EdgeRoad(
    val a: Pt, val b: Pt, val px: Float, val pz: Float,
    val xs: FloatArray, val zs: FloatArray, val ys: FloatArray, val bridge: BooleanArray,
    val ui: Int, val vi: Int, val len: Float,
  )

  private data class Seg(
    val ax: Float, val az: Float, val bx: Float, val bz: Float,
    val ay: Float, val by: Float,
  )

  private val edges: List<EdgeRoad>
  private val segs: List<Seg>
  private val nodeEdges: Map<Int, List<Int>>

  init {
    val pairs = connectDistricts()
    val built = pairs.map { (u, v) -> buildEdge(u, v) }
    edges = built
    val sg = mutableListOf<Seg>()
    for (e in built) {
      for (i in 0 until e.xs.size - 1) {
        if (!segmentVisible(e, i)) continue
        sg.add(Seg(e.xs[i], e.zs[i], e.xs[i + 1], e.zs[i + 1], e.ys[i], e.ys[i + 1]))
      }
    }
    segs = sg
    val adj = mutableMapOf<Int, MutableList<Int>>()
    built.forEachIndexed { idx, e ->
      adj.getOrPut(e.ui) { mutableListOf() }.add(idx)
      adj.getOrPut(e.vi) { mutableListOf() }.add(idx)
    }
    nodeEdges = adj
  }

  val mesh: TerrainMesh by lazy { buildMeshInternal() }

  /**
   * Drivable surface height: road/bridge deck height when within 6m of
   * a road centreline, otherwise raw terrain height.
   */
  fun surfaceHeightAt(x: Float, z: Float): Float {
    var bestD2 = 36f
    var bestY = Float.NaN
    for (s in segs) {
      val vx = s.bx - s.ax
      val vz = s.bz - s.az
      val wx = x - s.ax
      val wz = z - s.az
      val len2 = vx * vx + vz * vz
      val t = if (len2 > 1e-9f) ((wx * vx + wz * vz) / len2).coerceIn(0f, 1f) else 0f
      val dx = wx - vx * t
      val dz = wz - vz * t
      val d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        bestY = s.ay + (s.by - s.ay) * t
      }
    }
    return if (bestY.isNaN()) TerrainBuilder.heightAt(x, z) else bestY
  }

  fun edgeCount(): Int = edges.size

  fun edgeLength(index: Int): Float = edges[index].len

  /** Interpolated point on an edge centreline. [px]/[pz] is the right-of-a-to-b unit perpendicular. */
  data class EdgeSample(val x: Float, val y: Float, val z: Float, val px: Float, val pz: Float, val yawAB: Float)

  fun edgeSampleAt(index: Int, sMeters: Float): EdgeSample {
    val e = edges[index]
    val spacing = e.len / max(1, e.xs.size - 1)
    val s = sMeters.coerceIn(0f, e.len)
    val fi = (s / spacing).coerceIn(0f, max(0, e.xs.size - 2).toFloat())
    val i = fi.toInt()
    val t = (fi - i).coerceIn(0f, 1f)
    fun lerp(a: FloatArray): Float = a[i] + (a[i + 1] - a[i]) * t
    val yawAB = kotlin.math.atan2((e.b.x - e.a.x).toDouble(), (e.b.z - e.a.z).toDouble()).toFloat()
    return EdgeSample(lerp(e.xs), lerp(e.ys), lerp(e.zs), e.px, e.pz, yawAB)
  }

  /**
   * Next edge at the arrival node (random, excluding the current edge),
   * or null at a dead end. Returns (edgeIdx, dirSign): +1 enters from
   * the edge's a-end, -1 from its b-end.
   */
  fun nextEdge(current: Int, atB: Boolean, rnd: kotlin.random.Random): Pair<Int, Int>? {
    val e = edges[current]
    val node = if (atB) e.vi else e.ui
    val cands = nodeEdges[node].orEmpty().filter { it != current }
    if (cands.isEmpty()) return null
    val pick = cands[rnd.nextInt(cands.size)]
    val ne = edges[pick]
    val dirSign = if (ne.ui == node) 1 else -1
    return pick to dirSign
  }

  private fun districtPt(i: Int): Pt {
    val d = GeoMap.districts[i]
    return Pt(GeoMap.lonToWorldX(d.lon), GeoMap.latToWorldZ(d.lat))
  }

  private fun connectDistricts(): List<Pair<Int, Int>> {
    val n = GeoMap.districts.size
    val pts = (0 until n).map { districtPt(it) }
    fun dist(u: Int, v: Int): Double =
      hypot((pts[u].x - pts[v].x).toDouble(), (pts[u].z - pts[v].z).toDouble())

    val pairs = mutableListOf<Pair<Int, Int>>()
    val seen = mutableSetOf<Pair<Int, Int>>()
    fun addPair(u: Int, v: Int) {
      val key = min(u, v) to max(u, v)
      if (seen.add(key)) pairs.add(key)
    }

    // Minimum spanning tree (Prim).
    val inTree = BooleanArray(n)
    val best = DoubleArray(n) { Double.MAX_VALUE }
    val parent = IntArray(n) { -1 }
    best[0] = 0.0
    repeat(n) {
      var u = -1
      var bd = Double.MAX_VALUE
      for (i in 0 until n) {
        if (!inTree[i] && best[i] < bd) { bd = best[i]; u = i }
      }
      if (u >= 0) {
        inTree[u] = true
        if (parent[u] >= 0) addPair(parent[u], u)
        for (v in 0 until n) {
          if (!inTree[v]) {
            val d = dist(u, v)
            if (d < best[v]) { best[v] = d; parent[v] = u }
          }
        }
      }
    }
    // Nearest-neighbour extras for loops.
    for (u in 0 until n) {
      var bv = -1
      var bd = Double.MAX_VALUE
      for (v in 0 until n) {
        if (v != u) {
          val d = dist(u, v)
          if (d < bd) { bd = d; bv = v }
        }
      }
      if (bv >= 0) addPair(u, bv)
    }
    return pairs
  }

  private fun buildEdge(ui: Int, vi: Int): EdgeRoad {
    val a = districtPt(ui)
    val b = districtPt(vi)
    val dx = b.x - a.x
    val dz = b.z - a.z
    val len = max(1f, hypot(dx.toDouble(), dz.toDouble()).toFloat())
    val px = -dz / len
    val pz = dx / len
    val steps = max(1, (len / SAMPLE_STEP).toInt())
    val count = steps + 1
    val xs = FloatArray(count)
    val zs = FloatArray(count)
    val ys = FloatArray(count)
    val rds = FloatArray(count)
    for (i in 0 until count) {
      val t = i.toFloat() / steps
      val cx = a.x + dx * t
      val cz = a.z + dz * t
      xs[i] = cx
      zs[i] = cz
      var y = -1e9f
      for (off in ACROSS) {
        y = max(y, TerrainBuilder.heightAt(cx + px * off, cz + pz * off))
      }
      ys[i] = y + 0.3f
      rds[i] = TerrainBuilder.riverDistanceAt(cx, cz)
    }
    // Lift river crossings to bridge decks.
    val bridge = BooleanArray(count)
    var i = 0
    while (i < count) {
      if (rds[i] < 26f) {
        var e = i
        while (e + 1 < count && rds[e + 1] < 26f) e++
        var deck = -1e9f
        for (k in max(0, i - 2)..min(count - 1, e + 2)) deck = max(deck, ys[k])
        deck += 1.0f
        for (k in i..e) { ys[k] = deck; bridge[k] = true }
        if (i - 1 >= 0) ys[i - 1] += (deck - ys[i - 1]) * 0.65f
        if (i - 2 >= 0) ys[i - 2] += (deck - ys[i - 2]) * 0.3f
        if (e + 1 < count) ys[e + 1] += (deck - ys[e + 1]) * 0.65f
        if (e + 2 < count) ys[e + 2] += (deck - ys[e + 2]) * 0.3f
        i = e + 1
      } else {
        i++
      }
    }
    // One light smoothing pass.
    val sm = ys.copyOf()
    for (k in 1 until count - 1) {
      sm[k] = (ys[k - 1] + 2f * ys[k] + ys[k + 1]) / 4f
    }
    sm.copyInto(ys)
    return EdgeRoad(a, b, px, pz, xs, zs, ys, bridge, ui, vi, len)
  }

  private fun segmentVisible(e: EdgeRoad, i: Int): Boolean {
    val mx = (e.xs[i] + e.xs[i + 1]) * 0.5f
    val mz = (e.zs[i] + e.zs[i + 1]) * 0.5f
    if (hypot(mx.toDouble(), mz.toDouble()) < CITY_SKIP) return false
    if (hypot((mx - e.a.x).toDouble(), (mz - e.a.z).toDouble()) < TOWN_SKIP) return false
    if (hypot((mx - e.b.x).toDouble(), (mz - e.b.z).toDouble()) < TOWN_SKIP) return false
    return true
  }

  private fun buildMeshInternal(): TerrainMesh {
    val out = mutableListOf<Float>()
    fun vert(x: Float, y: Float, z: Float, r: Float, g: Float, b: Float) {
      out.add(x); out.add(y); out.add(z); out.add(r); out.add(g); out.add(b)
    }
    fun quad(
      ax: Float, ay: Float, az: Float, ar: Float, ag: Float, ab: Float,
      bx: Float, by: Float, bz: Float, br: Float, bg: Float, bb: Float,
      cx: Float, cy: Float, cz: Float, cr: Float, cg: Float, cb: Float,
      dx: Float, dy: Float, dz: Float, dr: Float, dg: Float, db: Float,
    ) {
      vert(ax, ay, az, ar, ag, ab); vert(bx, by, bz, br, bg, bb); vert(cx, cy, cz, cr, cg, cb)
      vert(ax, ay, az, ar, ag, ab); vert(cx, cy, cz, cr, cg, cb); vert(dx, dy, dz, dr, dg, db)
    }

    // Palettes across the road: [edge, asphalt, centre line, asphalt, edge].
    val palNormal = listOf(
      Triple(0.74f, 0.74f, 0.71f), Triple(0.22f, 0.22f, 0.24f), Triple(0.85f, 0.72f, 0.25f),
      Triple(0.22f, 0.22f, 0.24f), Triple(0.74f, 0.74f, 0.71f),
    )
    val palBridge = listOf(
      Triple(0.45f, 0.45f, 0.44f), Triple(0.52f, 0.52f, 0.50f), Triple(0.85f, 0.72f, 0.25f),
      Triple(0.52f, 0.52f, 0.50f), Triple(0.45f, 0.45f, 0.44f),
    )

    for (e in edges) {
      for (i in 0 until e.xs.size - 1) {
        if (!segmentVisible(e, i)) continue
        val pal = if (e.bridge[i] || e.bridge[i + 1]) palBridge else palNormal
        for (k in 0 until 4) {
          val o0 = ACROSS[k]
          val o1 = ACROSS[k + 1]
          val (r0, g0, b0) = pal[k]
          val (r1, g1, b1) = pal[k + 1]
          quad(
            e.xs[i] + e.px * o0, e.ys[i], e.zs[i] + e.pz * o0, r0, g0, b0,
            e.xs[i] + e.px * o1, e.ys[i], e.zs[i] + e.pz * o1, r1, g1, b1,
            e.xs[i + 1] + e.px * o1, e.ys[i + 1], e.zs[i + 1] + e.pz * o1, r1, g1, b1,
            e.xs[i + 1] + e.px * o0, e.ys[i + 1], e.zs[i + 1] + e.pz * o0, r0, g0, b0,
          )
        }
      }
      // Bridge pillars every ~30m over water.
      val ux = e.b.x - e.a.x
      val uz = e.b.z - e.a.z
      val ul = max(1f, hypot(ux.toDouble(), uz.toDouble()).toFloat())
      val axn = ux / ul
      val azn = uz / ul
      for (i in e.xs.indices) {
        if (!e.bridge[i] || i % 3 != 0) continue
        val cx = e.xs[i]
        val cz = e.zs[i]
        if (hypot(cx.toDouble(), cz.toDouble()) < CITY_SKIP) continue
        if (hypot((cx - e.a.x).toDouble(), (cz - e.a.z).toDouble()) < TOWN_SKIP) continue
        if (hypot((cx - e.b.x).toDouble(), (cz - e.b.z).toDouble()) < TOWN_SKIP) continue
        val topY = e.ys[i] - 0.2f
        val botY = min(TerrainBuilder.heightAt(cx, cz) - 0.4f, topY - 1.5f)
        val hl = 1.3f
        val hw = 2.8f
        fun corner(al: Float, ac: Float, y: Float): Triple<Float, Float, Float> =
          Triple(cx + axn * al + e.px * ac, y, cz + azn * al + e.pz * ac)
        val tpp = corner(hl, hw, topY)
        val tpm = corner(hl, -hw, topY)
        val tmp = corner(-hl, hw, topY)
        val tmm = corner(-hl, -hw, topY)
        val bpp = corner(hl, hw, botY)
        val bpm = corner(hl, -hw, botY)
        val bmp = corner(-hl, hw, botY)
        val bmm = corner(-hl, -hw, botY)
        fun face(
          p1: Triple<Float, Float, Float>, p2: Triple<Float, Float, Float>,
          p3: Triple<Float, Float, Float>, p4: Triple<Float, Float, Float>, shade: Float,
        ) {
          val r = 0.52f * shade
          val g = 0.52f * shade
          val b = 0.50f * shade
          quad(
            p1.first, p1.second, p1.third, r, g, b,
            p2.first, p2.second, p2.third, r, g, b,
            p3.first, p3.second, p3.third, r, g, b,
            p4.first, p4.second, p4.third, r, g, b,
          )
        }
        face(tpp, tmp, bmp, bpp, 0.8f)
        face(tpm, bpm, bmm, tmm, 0.65f)
        face(tpp, bpp, bpm, tpm, 0.72f)
        face(tmp, tmm, bmm, bmp, 0.72f)
      }
    }
    val arr = out.toFloatArray()
    return TerrainMesh(arr, arr.size / 6)
  }
}

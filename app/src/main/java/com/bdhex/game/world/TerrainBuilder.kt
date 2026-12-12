package com.bdhex.game.world

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Non-indexed triangle soup: interleaved (x, y, z, r, g, b) for the colour shader. */
data class TerrainMesh(val data: FloatArray, val vertexCount: Int)

/**
 * P2 terrain: a heightfield over the real Bangladesh bounding box,
 * clipped to a simplified national border polygon, with rivers carved
 * in from [GeoMap]. One grid drives both the mesh and runtime ground
 * height queries (car height, building grounding) so they always agree.
 *
 * The P1 city area (origin, radius ~300m) is flattened to y=0 so the
 * Kenney tile city sits unchanged on top of the geo terrain.
 */
object TerrainBuilder {

  const val STEP = 25f
  const val MIN_X = -1750f
  const val MAX_X = 1750f
  const val MIN_Z = -2050f
  const val MAX_Z = 2050f

  val NX: Int = ((MAX_X - MIN_X) / STEP).toInt() + 1
  val NZ: Int = ((MAX_Z - MIN_Z) / STEP).toInt() + 1

  // Simplified Bangladesh border, (lon, lat), clockwise from the NW corner.
  private val border: List<Pair<Double, Double>> = listOf(
    88.48 to 26.62, 88.85 to 26.55, 89.05 to 26.30, 89.35 to 26.05,
    89.85 to 25.95, 90.10 to 25.45, 90.55 to 25.30, 91.05 to 25.35,
    91.60 to 25.25, 92.05 to 25.05, 92.35 to 24.85, 92.25 to 24.30,
    92.15 to 23.85, 92.30 to 23.40, 92.35 to 22.95, 92.20 to 22.45,
    92.35 to 22.05, 92.30 to 21.45, 92.95 to 21.45, 92.55 to 21.00,
    92.30 to 20.70, 92.05 to 21.15, 91.85 to 21.75, 91.80 to 22.30,
    91.45 to 22.55, 91.10 to 22.85, 90.85 to 22.70, 90.65 to 22.45,
    90.40 to 22.15, 90.05 to 22.05, 89.75 to 22.25, 89.45 to 22.10,
    89.05 to 22.15, 88.85 to 22.20, 88.60 to 21.75, 88.35 to 22.05,
    88.15 to 22.45, 88.05 to 23.00, 88.10 to 23.65, 88.00 to 24.15,
    88.15 to 24.70, 88.05 to 25.15, 88.20 to 25.55, 88.35 to 25.95,
    88.45 to 26.30,
  )

  /** Border polygon in world XZ (for the minimap). */
  fun borderWorld(): List<Pair<Float, Float>> =
    border.map { (lon, lat) -> GeoMap.lonToWorldX(lon) to GeoMap.latToWorldZ(lat) }

  private data class Seg(val ax: Float, val az: Float, val bx: Float, val bz: Float)

  private val riverSegs: List<Seg> = GeoMap.rivers.flatMap { river ->
    val pts = river.points.map { (lat, lon) -> GeoMap.lonToWorldX(lon) to GeoMap.latToWorldZ(lat) }
    pts.zipWithNext { a, b -> Seg(a.first, a.second, b.first, b.second) }
  }

  private val heights = FloatArray(NX * NZ)
  private val riverDists = FloatArray(NX * NZ)
  private val insideBorder = BooleanArray(NX * NZ)
  private val vertColors = FloatArray(NX * NZ * 3)

  init {
    for (iz in 0 until NZ) {
      for (ix in 0 until NX) {
        val idx = iz * NX + ix
        val x = MIN_X + ix * STEP
        val z = MIN_Z + iz * STEP
        val lon = GeoMap.worldXToLon(x)
        val lat = GeoMap.worldZToLat(z)
        val inside = pointInBorder(lon, lat)
        insideBorder[idx] = inside
        val rd = distToRivers(x, z)
        riverDists[idx] = rd

        var y = GeoMap.elevationAt(lat, lon)
        if (rd < 22f) {
          val t = 1f - rd / 22f
          y += (0.35f - y) * t * t
        }
        // Flatten the P1 city plateau.
        val d0 = hypot(x.toDouble(), z.toDouble()).toFloat()
        if (d0 < 450f) {
          val u = ((d0 - 300f) / 150f).coerceIn(0f, 1f)
          val s = u * u * (3f - 2f * u)
          y *= s
        }
        if (!inside) y = -2.2f
        heights[idx] = y
      }
    }
    // Per-vertex colours with baked slope shading.
    for (iz in 0 until NZ) {
      for (ix in 0 until NX) {
        val idx = iz * NX + ix
        val (r, g, b) = colorAt(idx)
        val shade = shadeAt(ix, iz)
        vertColors[idx * 3] = r * shade
        vertColors[idx * 3 + 1] = g * shade
        vertColors[idx * 3 + 2] = b * shade
      }
    }
  }

  /** Ground height at a world position (bilinear over the terrain grid). */
  fun heightAt(x: Float, z: Float): Float {
    val fx = ((x - MIN_X) / STEP).coerceIn(0f, (NX - 1).toFloat())
    val fz = ((z - MIN_Z) / STEP).coerceIn(0f, (NZ - 1).toFloat())
    val ix = floor(fx.toDouble()).toInt().coerceAtMost(NX - 2)
    val iz = floor(fz.toDouble()).toInt().coerceAtMost(NZ - 2)
    val tx = (fx - ix).coerceIn(0f, 1f)
    val tz = (fz - iz).coerceIn(0f, 1f)
    val i00 = iz * NX + ix
    val i10 = i00 + 1
    val i01 = i00 + NX
    val i11 = i01 + 1
    val h0 = heights[i00] + (heights[i10] - heights[i00]) * tx
    val h1 = heights[i01] + (heights[i11] - heights[i01]) * tx
    return h0 + (h1 - h0) * tz
  }

  /** Distance from a world point to the nearest river centreline. */
  fun riverDistanceAt(x: Float, z: Float): Float = distToRivers(x, z)

  fun buildMesh(): TerrainMesh {
    val quads = (NX - 1) * (NZ - 1)
    val data = FloatArray(quads * 6 * 6)
    var o = 0
    fun put(ix: Int, iz: Int) {
      val idx = iz * NX + ix
      data[o++] = MIN_X + ix * STEP
      data[o++] = heights[idx]
      data[o++] = MIN_Z + iz * STEP
      data[o++] = vertColors[idx * 3]
      data[o++] = vertColors[idx * 3 + 1]
      data[o++] = vertColors[idx * 3 + 2]
    }
    for (iz in 0 until NZ - 1) {
      for (ix in 0 until NX - 1) {
        put(ix, iz); put(ix + 1, iz); put(ix + 1, iz + 1)
        put(ix, iz); put(ix + 1, iz + 1); put(ix, iz + 1)
      }
    }
    return TerrainMesh(data, data.size / 6)
  }

  private fun pointInBorder(lon: Double, lat: Double): Boolean {
    var inside = false
    var j = border.size - 1
    for (i in border.indices) {
      val (xi, yi) = border[i]
      val (xj, yj) = border[j]
      val intersect = (yi > lat) != (yj > lat) &&
        lon < (xj - xi) * (lat - yi) / (yj - yi) + xi
      if (intersect) inside = !inside
      j = i
    }
    return inside
  }

  private fun distToRivers(x: Float, z: Float): Float {
    var best = Float.MAX_VALUE
    for (s in riverSegs) {
      val d = distToSeg(x, z, s)
      if (d < best) best = d
    }
    return best
  }

  private fun distToSeg(px: Float, pz: Float, s: Seg): Float {
    val vx = s.bx - s.ax
    val vz = s.bz - s.az
    val wx = px - s.ax
    val wz = pz - s.az
    val len2 = vx * vx + vz * vz
    val t = if (len2 > 1e-9f) ((wx * vx + wz * vz) / len2).coerceIn(0f, 1f) else 0f
    val dx = wx - vx * t
    val dz = wz - vz * t
    return sqrt(dx * dx + dz * dz)
  }

  private fun shadeAt(ix: Int, iz: Int): Float {
    if (!insideBorder[iz * NX + ix]) return 1f
    val xl = heights[iz * NX + max(0, ix - 1)]
    val xr = heights[iz * NX + min(NX - 1, ix + 1)]
    val zd = heights[max(0, iz - 1) * NX + ix]
    val zu = heights[min(NZ - 1, iz + 1) * NX + ix]
    val gx = (xr - xl) / (2f * STEP)
    val gz = (zu - zd) / (2f * STEP)
    val ny = 1f / sqrt(1f + gx * gx + gz * gz)
    return 0.68f + 0.32f * ny
  }

  private fun colorAt(idx: Int): Triple<Float, Float, Float> {
    if (!insideBorder[idx]) return Triple(0.10f, 0.34f, 0.54f)
    val rd = riverDists[idx]
    val land = landColor(heights[idx].coerceAtLeast(0f))
    return when {
      rd < 7f -> Triple(0.16f, 0.46f, 0.66f)
      rd < 18f -> {
        val sand = Triple(0.72f, 0.66f, 0.50f)
        val t = (rd - 7f) / 11f
        Triple(
          sand.first + (land.first - sand.first) * t,
          sand.second + (land.second - sand.second) * t,
          sand.third + (land.third - sand.third) * t,
        )
      }
      else -> land
    }
  }

  private fun landColor(e: Float): Triple<Float, Float, Float> {
    // Elevation bands: paddy green -> light -> dry -> brown -> rock.
    val stops = listOf(
      0f to Triple(0.33f, 0.54f, 0.27f),
      4f to Triple(0.40f, 0.57f, 0.28f),
      9f to Triple(0.52f, 0.57f, 0.32f),
      16f to Triple(0.58f, 0.55f, 0.36f),
      24f to Triple(0.60f, 0.53f, 0.40f),
      34f to Triple(0.58f, 0.56f, 0.54f),
    )
    if (e <= stops.first().first) return stops.first().second
    for (i in 1 until stops.size) {
      val (e1, c1) = stops[i]
      if (e <= e1) {
        val (e0, c0) = stops[i - 1]
        val t = ((e - e0) / (e1 - e0)).coerceIn(0f, 1f)
        return Triple(
          c0.first + (c1.first - c0.first) * t,
          c0.second + (c1.second - c0.second) * t,
          c0.third + (c1.third - c0.third) * t,
        )
      }
    }
    return stops.last().second
  }

  // Referenced to keep abs() import honest for future noise helpers.
  internal val absUnused: Float = abs(0f)
}

package com.bdhex.game.world

import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.sin

/** A district/town anchor on the real Bangladesh map (approx. HQ coordinates). */
data class District(val name: String, val lat: Double, val lon: Double)

/** A named river polyline through real lat/lon waypoints (simplified). */
data class River(val name: String, val points: List<Pair<Double, Double>>)

/**
 * P2 foundation: real Bangladesh geography -> game world coordinates.
 *
 * Single source of truth for terrain, rivers, district towns, minimap and
 * the full map. Stylized scale (spec.md): 1 degree = [PER_DEG] metres,
 * north = -Z, east = +X. The country spans roughly 3050m x 4030m.
 *
 * District coordinates are approximate headquarters positions; river
 * polylines are simplified centerlines. Both are pure data - mesh
 * generation lands in later P2 tasks.
 */
object GeoMap {

  const val PER_DEG = 650f
  const val CENTER_LAT = 23.6
  const val CENTER_LON = 90.35

  // Real Bangladesh bounding box (lon 88.0..92.7, lat 20.5..26.7 approx.).
  const val MIN_LON = 88.0
  const val MAX_LON = 92.7
  const val MIN_LAT = 20.5
  const val MAX_LAT = 26.7

  fun lonToWorldX(lon: Double): Float = ((lon - CENTER_LON) * PER_DEG).toFloat()
  fun latToWorldZ(lat: Double): Float = (-(lat - CENTER_LAT) * PER_DEG).toFloat()
  fun worldXToLon(x: Float): Double = x / PER_DEG + CENTER_LON
  fun worldZToLat(z: Float): Double = CENTER_LAT - z / PER_DEG

  /** World-space position of one district. */
  fun District.worldX() = lonToWorldX(lon)
  fun District.worldZ() = latToWorldZ(lat)

  /**
   * Gentle stylized elevation (metres): flat delta base with the
   * Chittagong Hill Tracts, Sylhet hills and the northern foothills
   * raised. Deterministic smooth bumps only - no random noise in geo
   * space, fine ripple is added by the terrain mesher later.
   */
  fun elevationAt(lat: Double, lon: Double): Float {
    var e = 3f
    e += bump(lat, lon, 22.6, 92.1, 0.95, 30f)   // Chittagong Hill Tracts
    e += bump(lat, lon, 24.9, 91.85, 0.5, 9f)    // Sylhet hills
    e += bump(lat, lon, 26.1, 88.6, 0.55, 6f)    // Panchagarh foothills
    e += bump(lat, lon, 25.1, 91.7, 0.4, 5f)     // Sunamganj/Habiganj rises
    val ripple = sin(lat * 12.3) * cos(lon * 9.7) * 0.35
    return (e + ripple).toFloat().coerceAtLeast(0.5f)
  }

  private fun bump(lat: Double, lon: Double, cLat: Double, cLon: Double, radiusDeg: Double, amp: Float): Float {
    val dx = lon - cLon
    val dy = lat - cLat
    val d2 = (dx * dx + dy * dy) / (radiusDeg * radiusDeg)
    if (d2 > 4.0) return 0f
    return (amp * exp(-d2)).toFloat()
  }

  val districts: List<District> = listOf(
    // Dhaka division
    District("Dhaka", 23.81, 90.41), District("Gazipur", 23.99, 90.42),
    District("Narayanganj", 23.62, 90.50), District("Tangail", 24.25, 89.92),
    District("Kishoreganj", 24.44, 90.78), District("Narsingdi", 23.92, 90.72),
    District("Munshiganj", 23.54, 90.53), District("Manikganj", 23.86, 90.00),
    District("Faridpur", 23.48, 89.84), District("Madaripur", 23.17, 90.21),
    District("Shariatpur", 23.24, 90.34), District("Rajbari", 23.76, 89.65),
    District("Gopalganj", 23.00, 89.83),
    // Chattogram division
    District("Chattogram", 22.36, 91.83), District("Cox's Bazar", 21.44, 92.96),
    District("Feni", 23.02, 91.40), District("Cumilla", 23.47, 91.18),
    District("Chandpur", 23.22, 90.64), District("Brahmanbaria", 23.96, 91.22),
    District("Khagrachari", 23.12, 91.98), District("Rangamati", 22.65, 92.17),
    District("Bandarban", 22.19, 92.22), District("Lakshmipur", 22.94, 90.83),
    District("Noakhali", 22.87, 91.10),
    // Khulna division
    District("Khulna", 22.82, 89.57), District("Jashore", 23.16, 89.18),
    District("Satkhira", 22.72, 89.07), District("Bagerhat", 22.65, 89.80),
    District("Kushtia", 23.90, 89.12), District("Chuadanga", 23.65, 88.85),
    District("Meherpur", 23.78, 88.63), District("Magura", 23.49, 89.42),
    District("Narail", 23.17, 89.51), District("Jhenaidah", 23.55, 89.18),
    // Rajshahi division
    District("Rajshahi", 24.37, 88.60), District("Bogura", 24.85, 89.37),
    District("Pabna", 24.01, 89.24), District("Sirajganj", 24.46, 89.70),
    District("Natore", 24.41, 88.98), District("Naogaon", 24.81, 88.93),
    District("Joypurhat", 25.09, 89.02), District("Chapainawabganj", 24.60, 88.28),
    // Sylhet division
    District("Sylhet", 24.89, 91.87), District("Moulvibazar", 24.34, 91.77),
    District("Habiganj", 24.38, 91.42), District("Sunamganj", 25.07, 91.41),
    // Barishal division
    District("Barishal", 22.70, 90.36), District("Patuakhali", 22.34, 90.34),
    District("Bhola", 22.69, 90.65), District("Pirojpur", 22.58, 89.98),
    District("Jhalokati", 22.64, 90.20), District("Barguna", 22.15, 90.11),
    // Rangpur division
    District("Rangpur", 25.74, 89.25), District("Dinajpur", 25.63, 88.65),
    District("Gaibandha", 25.33, 89.55), District("Kurigram", 25.81, 89.65),
    District("Lalmonirhat", 25.99, 88.90), District("Nilphamari", 25.93, 88.86),
    District("Panchagarh", 26.34, 88.56), District("Thakurgaon", 26.04, 88.46),
    // Mymensingh division
    District("Mymensingh", 24.75, 90.42), District("Sherpur", 25.02, 89.68),
    District("Netrokona", 24.87, 90.73), District("Jamalpur", 24.94, 89.95),
  )

  val rivers: List<River> = listOf(
    River("Padma", listOf(
      23.90 to 88.10, 23.95 to 88.60, 23.80 to 89.10,
      23.60 to 89.60, 23.45 to 90.20, 23.25 to 90.60,
    )),
    River("Jamuna", listOf(
      25.60 to 89.75, 25.20 to 89.70, 24.80 to 89.65,
      24.40 to 89.70, 24.00 to 89.80, 23.80 to 89.90,
    )),
    River("Meghna", listOf(
      23.22 to 90.64, 22.90 to 90.80, 22.60 to 90.90,
      22.30 to 91.00, 22.10 to 91.20, 21.90 to 91.40,
    )),
    River("Tista", listOf(
      26.20 to 89.00, 25.90 to 89.20, 25.60 to 89.50, 25.30 to 89.60,
    )),
    River("Surma-Kushiara", listOf(
      25.20 to 92.20, 25.00 to 91.90, 24.90 to 91.60, 24.70 to 91.30, 24.40 to 91.00,
    )),
    River("Karnaphuli", listOf(
      22.50 to 92.40, 22.40 to 92.10, 22.35 to 91.90, 22.27 to 91.83,
    )),
    River("Buriganga-Shitalakshya", listOf(
      23.72 to 90.28, 23.78 to 90.42, 23.70 to 90.56, 23.62 to 90.66,
    )),
  )

  /** District nearest to a world position (for labels/missions later). */
  fun nearestDistrict(worldX: Float, worldZ: Float): District {
    var best: District = districts[0]
    var bestD = Double.MAX_VALUE
    for (d in districts) {
      val dx = (d.worldX() - worldX).toDouble()
      val dz = (d.worldZ() - worldZ).toDouble()
      val dist = dx * dx + dz * dz
      if (dist < bestD) { bestD = dist; best = d }
    }
    return best
  }

  /** True when a lat/lon is inside the Bangladesh bounding box. */
  fun insideBangladesh(lat: Double, lon: Double): Boolean =
    lon in MIN_LON..MAX_LON && lat in MIN_LAT..MAX_LAT
}

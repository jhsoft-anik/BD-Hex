package com.bdhex.game.world

import kotlin.math.abs
import kotlin.random.Random

/** One GLB object placed in the city. [scale] multiplies the model loaded at its reference size. */
data class Placed(
  val assetPath: String,
  val x: Float,
  val y: Float,
  val z: Float,
  val yawDeg: Float,
  val scale: Float,
)

data class CellCollider(val minX: Float, val maxX: Float, val minZ: Float, val maxZ: Float)

/** A traffic-signal pole at a city intersection corner, facing the crossing centre. */
data class TrafficPole(val x: Float, val z: Float, val yawDeg: Float, val northSouth: Boolean)

/**
 * Catalog entry for one city asset. [nativeW]/[nativeH]/[nativeD] are the
 * measured raw GLB bounds; [refHeight]/[refLength] is the in-game size
 * the model is normalized to on load (see SCALE-STANDARD.md).
 */
data class AssetSpec(
  val path: String,
  val nativeW: Float,
  val nativeH: Float,
  val nativeD: Float,
  val refHeight: Float = 0f,
  val refLength: Float = 0f,
  val yawCorrectionDeg: Float = 0f,
) {
  val byHeight: Boolean get() = refHeight > 0f
}

/**
 * The P1 Big City: Kenney road-tile avenues on a 16 m block grid,
 * buildings from CityKit/KayKit/CityPack at human-accurate sizes,
 * trees in empty plots, parked cars along avenues. Deterministic
 * (fixed seed) so the city is identical on every launch and in tests.
 */
object CityScene {

  const val TILE = 8f
  const val PITCH = 16f
  const val HALF = 192f
  val avenueLines: List<Float> = listOf(-192f, -128f, -64f, 0f, 64f, 128f, 192f)

  val specs: Map<String, AssetSpec> = listOf(
    // Kenney road tiles (native 1x0.21x1 -> 8m tiles)
    AssetSpec("road/grass-road.glb", 1f, 0.21f, 1f, refLength = 8f),
    AssetSpec("road/grass-road-corner.glb", 1f, 0.21f, 1f, refLength = 8f),
    AssetSpec("road/grass-road-crossing.glb", 1f, 0.21f, 1f, refLength = 8f),
    AssetSpec("road/grass-road-junction.glb", 1f, 0.21f, 1f, refLength = 8f),
    AssetSpec("road/grass-road-end.glb", 1f, 0.21f, 1f, refLength = 8f),
    AssetSpec("road/pavement-road.glb", 1f, 0.21f, 1f, refLength = 8f),
    AssetSpec("road/pavement-road-corner.glb", 1f, 0.21f, 1f, refLength = 8f),
    AssetSpec("road/pavement-road-crossing.glb", 1f, 0.21f, 1f, refLength = 8f),
    AssetSpec("road/tree.glb", 0.4f, 0.7f, 0.4f, refHeight = 6.5f),
    AssetSpec("road/tree-pine.glb", 0.44f, 0.89f, 0.44f, refHeight = 7f),
    // CityKit towers / blocks (native measured)
    AssetSpec("buildings/citykit_sky_a.glb", 1.24f, 2.88f, 1.24f, refHeight = 30f),
    AssetSpec("buildings/citykit_sky_b.glb", 1.24f, 4.48f, 1.24f, refHeight = 44f),
    AssetSpec("buildings/citykit_sky_d.glb", 1.24f, 5.50f, 1.37f, refHeight = 50f),
    AssetSpec("buildings/citykit_large_a.glb", 2.04f, 1.68f, 1.24f, refHeight = 16f),
    AssetSpec("buildings/citykit_large_g.glb", 2.32f, 2.48f, 1.82f, refHeight = 20f),
    AssetSpec("buildings/citykit_low_a.glb", 0.50f, 1.77f, 0.50f, refHeight = 16f),
    AssetSpec("buildings/citykit_low_c.glb", 0.50f, 2.22f, 0.50f, refHeight = 19f),
    AssetSpec("buildings/citykit_small_a.glb", 0.84f, 1.28f, 0.94f, refHeight = 13f),
    AssetSpec("buildings/citykit_small_e.glb", 1.64f, 0.88f, 0.97f, refHeight = 9f),
    // KayKit buildings (converted; native = OBJ dims x4.7 family factor)
    AssetSpec("buildings/kaykit_building_a.glb", 2.0f, 1.65f, 2.0f, refHeight = 12f),
    AssetSpec("buildings/kaykit_building_b.glb", 2.0f, 1.65f, 2.0f, refHeight = 12f),
    AssetSpec("buildings/kaykit_building_c.glb", 2.0f, 2.98f, 2.0f, refHeight = 20f),
    AssetSpec("buildings/kaykit_building_d.glb", 2.0f, 2.97f, 2.02f, refHeight = 20f),
    AssetSpec("buildings/kaykit_building_e.glb", 2.01f, 2.35f, 2.0f, refHeight = 16f),
    AssetSpec("buildings/kaykit_building_f.glb", 2.01f, 2.35f, 2.0f, refHeight = 16f),
    AssetSpec("buildings/kaykit_building_g.glb", 2.01f, 2.98f, 2.0f, refHeight = 20f),
    AssetSpec("buildings/kaykit_building_h.glb", 2.01f, 3.05f, 2.0f, refHeight = 20.5f),
    // CityPack buildings
    AssetSpec("buildings/pack_big.glb", 4.71f, 5.68f, 4.39f, refHeight = 16f),
    AssetSpec("buildings/pack_brown.glb", 2.28f, 4.08f, 2.20f, refHeight = 13f),
    AssetSpec("buildings/pack_green.glb", 2.42f, 3.48f, 1.34f, refHeight = 12f),
    AssetSpec("buildings/pack_red.glb", 2.42f, 3.48f, 1.34f, refHeight = 12f),
    AssetSpec("buildings/pack_pizza.glb", 1.33f, 3.47f, 1.34f, refHeight = 11f),
    // Cars (KayKit, converted; wheels are separate named parts)
    AssetSpec("vehicles/car_taxi.glb", 0.42f, 0.4f, 0.94f, refLength = 4.4f),
    AssetSpec("vehicles/car_sedan.glb", 0.42f, 0.4f, 0.94f, refLength = 4.4f),
    AssetSpec("vehicles/car_police.glb", 0.42f, 0.4f, 0.94f, refLength = 4.4f),
    AssetSpec("vehicles/rickshaw.glb", 1.28f, 1.82f, 2.5f, refLength = 2.5f),
    AssetSpec("vehicles/cng.glb", 1.52f, 1.99f, 3.09f, refLength = 2.7f),
    AssetSpec("vehicles/ship.glb", 2.6f, 3.35f, 9.1f, refLength = 32f),
    AssetSpec("characters/person.glb", 0.70f, 1.77f, 0.26f, refHeight = 1.75f),
    AssetSpec("characters/person2.glb", 0.70f, 1.77f, 0.26f, refHeight = 1.75f),
    AssetSpec("characters/person3.glb", 0.70f, 1.77f, 0.26f, refHeight = 1.75f),
    AssetSpec("characters/biz.glb", 0.0167f, 0.0155f, 0.0048f, refHeight = 1.75f),
    AssetSpec("characters/casual2.glb", 0.0167f, 0.0156f, 0.0048f, refHeight = 1.75f),
    AssetSpec("characters/farmer.glb", 0.0167f, 0.0155f, 0.0048f, refHeight = 1.75f),
  ).associateBy { it.path }

  fun footprint(spec: AssetSpec, targetH: Float, yawDeg: Float): Pair<Float, Float> {
    val s = targetH / spec.nativeH.coerceAtLeast(0.001f)
    var w = spec.nativeW * s
    var d = spec.nativeD * s
    val y = ((yawDeg % 360f) + 360f) % 360f
    if (y == 90f || y == 270f) { val t = w; w = d; d = t }
    return w to d
  }

  val placements: List<Placed>
  val colliders: List<CellCollider>
  val trafficPoles: List<TrafficPole>

  /** Drivable taxi spawn: x, z, yawRad (facing +Z down the central avenue). */
  const val TAXI_START_X = 2.0f
  const val TAXI_START_Z = 24f

  init {
    val placed = mutableListOf<Placed>()
    val cols = mutableListOf<CellCollider>()
    val rnd = Random(42)
    val avenues = avenueLines
    val avenueSet = avenues.toSet()

    fun roadTileAt(x: Float, z: Float, horizontal: Boolean, crossing: Boolean) {
      // Uniform pavement avenues (previously grass/pavement mixed per tile).
      val path = if (crossing) "road/pavement-road-crossing.glb" else "road/pavement-road.glb"
      val yaw = if (horizontal) 90f else 0f
      // Tile native height 0.21 * 8 = 1.68m; sink so the road surface sits at y~0.02.
      placed.add(Placed(path, x, -1.66f, z, yaw, 1f))
    }

    // Avenue tile chains (step 8m along each avenue line).
    for (ax in avenues) {
      var z = -HALF - 4f
      while (z <= HALF + 4f) {
        val atCross = avenues.any { az -> abs(z - az) < 5f }
        roadTileAt(ax, z, horizontal = false, crossing = atCross)
        z += TILE
      }
    }
    for (az in avenues) {
      var x = -HALF - 4f
      while (x <= HALF + 4f) {
        val atCross = avenues.any { ax -> abs(x - ax) < 5f }
        if (!atCross) roadTileAt(x, az, horizontal = true, crossing = false)
        x += TILE
      }
    }

    val skySpecs = listOf("buildings/citykit_sky_a.glb", "buildings/citykit_sky_b.glb", "buildings/citykit_sky_d.glb")
    val largeSpecs = listOf("buildings/citykit_large_a.glb", "buildings/citykit_large_g.glb")
    val lowSpecs = listOf("buildings/citykit_low_a.glb", "buildings/citykit_low_c.glb")
    val smallSpecs = listOf(
      "buildings/citykit_small_a.glb", "buildings/citykit_small_e.glb",
      "buildings/pack_brown.glb", "buildings/pack_green.glb", "buildings/pack_red.glb",
      "buildings/pack_pizza.glb", "buildings/pack_big.glb",
    )
    val kaykitSpecs = (1..8).map { "buildings/kaykit_building_${'a' + (it - 1)}.glb" }
    val treeSpecs = listOf("road/tree.glb", "road/tree-pine.glb")

    // Building plots on the 16m block grid between avenues.
    var gx = -HALF + PITCH * 0.5f
    while (gx <= HALF) {
      var gz = -HALF + PITCH * 0.5f
      while (gz <= HALF) {
        val nearVerticalRoad = avenues.any { abs(gx - it) < 13f }
        val nearHorizontalRoad = avenues.any { abs(gz - it) < 13f }
        if (!nearVerticalRoad && !nearHorizontalRoad) {
          val distC = kotlin.math.hypot(gx.toDouble(), gz.toDouble()).toFloat()
          val roll = rnd.nextFloat()
          if (roll < 0.84f) {
            val path = when {
              distC < 75f && rnd.nextFloat() < 0.55f -> skySpecs.random(rnd)
              distC < 110f && rnd.nextFloat() < 0.5f -> largeSpecs.random(rnd)
              distC < 150f && rnd.nextFloat() < 0.45f -> (lowSpecs + kaykitSpecs).random(rnd)
              else -> (smallSpecs + kaykitSpecs).random(rnd)
            }
            val spec = specs[path]
            if (spec != null) {
              val yawDeg = (rnd.nextInt(4) * 90).toFloat()
              val targetH = spec.refHeight * (0.85f + rnd.nextFloat() * 0.35f)
              val (fw, fd) = footprint(spec, targetH, yawDeg)
              placed.add(Placed(path, gx, 0f, gz, yawDeg, targetH / spec.refHeight))
              cols.add(CellCollider(gx - fw / 2, gx + fw / 2, gz - fd / 2, gz + fd / 2))
            }
          } else if (roll < 0.95f) {
            val treePath = treeSpecs.random(rnd)
            val jitter = 0.85f + rnd.nextFloat() * 0.4f
            placed.add(Placed(treePath, gx, 0f, gz, rnd.nextFloat() * 360f, jitter))
            cols.add(CellCollider(gx - 0.4f, gx + 0.4f, gz - 0.4f, gz + 0.4f))
          }
        }
        gz += PITCH
      }
      gx += PITCH
    }

    // Parked KayKit cars along the central avenue edges.
    val parkedCars = listOf(
      Triple("vehicles/car_sedan.glb", -2.6f to 60f, 0f),
      Triple("vehicles/car_police.glb", 2.6f to -44f, 180f),
      Triple("vehicles/car_sedan.glb", -2.6f to -96f, 0f),
      Triple("vehicles/car_taxi.glb", 2.6f to 88f, 180f),
    )
    for ((path, xz, yaw) in parkedCars) {
      placed.add(Placed(path, xz.first, 0f, xz.second, yaw, 1f))
      cols.add(CellCollider(xz.first - 1.0f, xz.first + 1.0f, xz.second - 2.3f, xz.second + 2.3f))
    }

    // Traffic signal poles at avenue intersections (visual, cycling in renderer).
    val poleList = mutableListOf<TrafficPole>()
    for (ax in avenues) {
      for (az in avenues) {
        val corners = listOf(
          Triple(5.2f, -5.2f, true),
          Triple(-5.2f, 5.2f, true),
          Triple(-5.2f, -5.2f, false),
          Triple(5.2f, 5.2f, false),
        )
        for ((sx, sz, ns) in corners) {
          val px3 = ax + sx
          val pz3 = az + sz
          val yawDeg = Math.toDegrees(kotlin.math.atan2((-sx).toDouble(), (-sz).toDouble())).toFloat()
          poleList.add(TrafficPole(px3, pz3, yawDeg, ns))
          cols.add(CellCollider(px3 - 0.3f, px3 + 0.3f, pz3 - 0.3f, pz3 + 0.3f))
        }
      }
    }
    trafficPoles = poleList

    // P2: district towns at real geo positions (GeoMap). Dhaka is the P1 city.
    for (district in GeoMap.districts) {
      val tcx = GeoMap.lonToWorldX(district.lon)
      val tcz = GeoMap.latToWorldZ(district.lat)
      if (kotlin.math.hypot(tcx.toDouble(), tcz.toDouble()) < 230.0) continue
      var ox = -50f
      while (ox <= 50f) {
        var oz = -50f
        while (oz <= 50f) {
          val bx = tcx + ox + (rnd.nextFloat() - 0.5f) * 6f
          val bz = tcz + oz + (rnd.nextFloat() - 0.5f) * 6f
          val bh = TerrainBuilder.heightAt(bx, bz)
          if (bh > -0.5f) {
            val tRoll = rnd.nextFloat()
            if (tRoll < 0.55f) {
              val isCenter = abs(ox) <= 10f && abs(oz) <= 10f
              val path = if (isCenter && rnd.nextFloat() < 0.5f) {
                lowSpecs.random(rnd)
              } else {
                (smallSpecs + kaykitSpecs).random(rnd)
              }
              val spec = specs[path]
              if (spec != null) {
                val yawDeg = (rnd.nextInt(4) * 90).toFloat()
                val targetH = spec.refHeight * (0.8f + rnd.nextFloat() * 0.4f)
                val (fw, fd) = footprint(spec, targetH, yawDeg)
                placed.add(Placed(path, bx, bh, bz, yawDeg, targetH / spec.refHeight))
                cols.add(CellCollider(bx - fw / 2, bx + fw / 2, bz - fd / 2, bz + fd / 2))
              }
            } else if (tRoll < 0.75f) {
              val treePath = treeSpecs.random(rnd)
              placed.add(Placed(treePath, bx, bh, bz, rnd.nextFloat() * 360f, 0.85f + rnd.nextFloat() * 0.4f))
              cols.add(CellCollider(bx - 0.4f, bx + 0.4f, bz - 0.4f, bz + 0.4f))
            }
          }
          oz += 20f
        }
        ox += 20f
      }
    }

    // P2: scattered village clusters + countryside trees between towns.
    var villageTries = 0
    var villagesPlaced = 0
    while (villagesPlaced < 85 && villageTries < 900) {
      villageTries++
      val vx = -1600f + rnd.nextFloat() * 3200f
      val vz = -1950f + rnd.nextFloat() * 3900f
      val vh = TerrainBuilder.heightAt(vx, vz)
      if (vh < 1.2f) continue
      if (TerrainBuilder.riverDistanceAt(vx, vz) < 20f) continue
      if (RoadNetwork.surfaceHeightAt(vx, vz) - vh > 0.1f) continue
      if (kotlin.math.hypot(vx.toDouble(), vz.toDouble()) < 340.0) continue
      var nearTown = false
      for (d in GeoMap.districts) {
        val tx = GeoMap.lonToWorldX(d.lon)
        val tz = GeoMap.latToWorldZ(d.lat)
        if (kotlin.math.hypot((vx - tx).toDouble(), (vz - tz).toDouble()) < 140.0) { nearTown = true; break }
      }
      if (nearTown) continue
      villagesPlaced++
      val houses = 3 + rnd.nextInt(4)
      for (h in 0 until houses) {
        val hx = vx + (rnd.nextFloat() - 0.5f) * 34f
        val hz = vz + (rnd.nextFloat() - 0.5f) * 34f
        val hh = TerrainBuilder.heightAt(hx, hz)
        if (hh < 1.0f) continue
        val path = (smallSpecs + kaykitSpecs).random(rnd)
        val spec = specs[path] ?: continue
        val yawDeg = (rnd.nextInt(4) * 90).toFloat()
        val targetH = spec.refHeight * (0.7f + rnd.nextFloat() * 0.5f)
        val (fw, fd) = footprint(spec, targetH, yawDeg)
        placed.add(Placed(path, hx, hh, hz, yawDeg, targetH / spec.refHeight))
        cols.add(CellCollider(hx - fw / 2, hx + fw / 2, hz - fd / 2, hz + fd / 2))
      }
      repeat(2) {
        val tx2 = vx + (rnd.nextFloat() - 0.5f) * 40f
        val tz2 = vz + (rnd.nextFloat() - 0.5f) * 40f
        val th = TerrainBuilder.heightAt(tx2, tz2)
        if (th > 1.0f) {
          placed.add(Placed(treeSpecs.random(rnd), tx2, th, tz2, rnd.nextFloat() * 360f, 0.85f + rnd.nextFloat() * 0.4f))
          cols.add(CellCollider(tx2 - 0.4f, tx2 + 0.4f, tz2 - 0.4f, tz2 + 0.4f))
        }
      }
    }
    var treeTries = 0
    var treesPlaced = 0
    while (treesPlaced < 320 && treeTries < 2400) {
      treeTries++
      val tx3 = -1650f + rnd.nextFloat() * 3300f
      val tz3 = -2000f + rnd.nextFloat() * 4000f
      val th3 = TerrainBuilder.heightAt(tx3, tz3)
      if (th3 < 1.2f) continue
      if (TerrainBuilder.riverDistanceAt(tx3, tz3) < 14f) continue
      if (RoadNetwork.surfaceHeightAt(tx3, tz3) - th3 > 0.1f) continue
      treesPlaced++
      placed.add(Placed(treeSpecs.random(rnd), tx3, th3, tz3, rnd.nextFloat() * 360f, 0.8f + rnd.nextFloat() * 0.7f))
      cols.add(CellCollider(tx3 - 0.4f, tx3 + 0.4f, tz3 - 0.4f, tz3 + 0.4f))
    }

    placements = placed
    colliders = cols
  }
}

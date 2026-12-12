package com.bdhex.game.engine

import android.content.Context
import com.bdhex.game.world.District
import com.bdhex.game.world.GeoMap
import kotlin.math.hypot
import kotlin.random.Random

/**
 * Delivery missions: drive to a pickup district, then deliver to
 * another district for a distance-based cash reward. Chains forever.
 * Pure state — the renderer draws the marker, Compose shows [text].
 */
class MissionSystem(appContext: Context) {

  private val rnd = Random(99)
  private val prefs = appContext.getSharedPreferences("bdhex_game", Context.MODE_PRIVATE)

  @Volatile var text: String = "Mission loading…"
  @Volatile var money: Int = prefs.getInt("money", 0)
  @Volatile var missionsDone: Int = prefs.getInt("missions", 0)
  @Volatile var hasTarget: Boolean = false

  private var stagePickup: Boolean = true
  private var fromDistrict: District? = null
  private var toDistrict: District? = null
  private var pickupX: Float = 0f
  private var pickupZ: Float = 0f
  private var deliverX: Float = 0f
  private var deliverZ: Float = 0f
  private var reward: Int = 0

  fun update(carX: Float, carZ: Float) {
    if (!hasTarget) {
      beginPickup(GeoMap.nearestDistrict(carX, carZ))
    }
    val tx = if (stagePickup) pickupX else deliverX
    val tz = if (stagePickup) pickupZ else deliverZ
    val dist = hypot((tx - carX).toDouble(), (tz - carZ).toDouble()).toFloat()
    if (dist < 22f) {
      if (stagePickup) {
        stagePickup = false
        text = "🚚 Deliver → ${toDistrict?.name ?: "?"}"
      } else {
        money += reward
        missionsDone++
        prefs.edit().putInt("money", money).putInt("missions", missionsDone).apply()
        beginPickup(toDistrict ?: GeoMap.nearestDistrict(carX, carZ))
      }
      return
    }
    val dRounded = dist.toInt()
    text = if (stagePickup) {
      "📦 Pickup → ${fromDistrict?.name ?: "?"} · ${dRounded}m"
    } else {
      "🚚 Deliver → ${toDistrict?.name ?: "?"} · ${dRounded}m · ৳$reward"
    }
  }

  fun markerX(): Float = if (stagePickup) pickupX else deliverX

  fun markerZ(): Float = if (stagePickup) pickupZ else deliverZ

  private fun districtPoint(d: District): Pair<Float, Float> =
    GeoMap.lonToWorldX(d.lon) + 10f to GeoMap.latToWorldZ(d.lat) + 16f

  private fun beginPickup(from: District) {
    fromDistrict = from
    val fp = districtPoint(from)
    pickupX = fp.first
    pickupZ = fp.second

    var dest: District = from
    var tries = 0
    while (tries < 40) {
      tries++
      val cand = GeoMap.districts[rnd.nextInt(GeoMap.districts.size)]
      if (cand == from) continue
      val cp = districtPoint(cand)
      val d = hypot((cp.first - fp.first).toDouble(), (cp.second - fp.second).toDouble()).toFloat()
      if (d in 400f..1800f) {
        dest = cand
        break
      }
    }
    if (dest == from) {
      dest = GeoMap.districts.maxByOrNull {
        val cp = districtPoint(it)
        hypot((cp.first - fp.first).toDouble(), (cp.second - fp.second).toDouble())
      } ?: from
    }
    toDistrict = dest
    val dp = districtPoint(dest)
    deliverX = dp.first
    deliverZ = dp.second
    val rideDist = hypot((dp.first - fp.first).toDouble(), (dp.second - fp.second).toDouble()).toFloat()
    reward = maxOf(150, (80f + rideDist * 1.2f).toInt())
    stagePickup = true
    hasTarget = true
    text = "📦 Pickup → ${from.name}"
  }
}

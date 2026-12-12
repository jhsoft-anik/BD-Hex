package com.bdhex.game.engine

import com.bdhex.game.world.GeoMap
import com.bdhex.game.world.RoadNetwork
import com.bdhex.game.world.TerrainBuilder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.max
import kotlin.random.Random

/**
 * P2 traffic: vehicles flowing over the highway graph (left-hand
 * traffic like Bangladesh), a few cars/rickshaws/CNGs on the P1 city
 * avenues, and launches sailing the Meghna and Karnaphuli rivers.
 * Agents are pure state — drawing is delegated to the renderer via
 * [draw] so each agent can set its own wheel angle before its draw.
 */
class TrafficSystem(models: Map<String, GlbModel>) {

  private val rnd = Random(7)

  private class HighwayAgent(
    val model: GlbModel,
    val speed: Float,
    val lateral: Float,
    val wheelRadius: Float,
  ) {
    var edgeIdx: Int = 0
    var s: Float = 0f
    var dirSign: Int = 1
    var yaw: Float = 0f
    var pitchDeg: Float = 0f
    var wheelAngle: Float = 0f
    var x: Float = 0f
    var y: Float = 0f
    var z: Float = 0f
  }

  private class CityAgent(
    val model: GlbModel,
    val speed: Float,
    val wheelRadius: Float,
  ) {
    var avenueX: Float = 0f
    var z: Float = 0f
    var dirZ: Int = 1
    var yaw: Float = 0f
    var wheelAngle: Float = 0f
    var x: Float = 0f
    var y: Float = 0f
  }

  private class ShipAgent(
    val model: GlbModel,
    val xs: FloatArray,
    val zs: FloatArray,
    val cum: FloatArray,
    val total: Float,
    val speed: Float,
  ) {
    var s: Float = 0f
    var dir: Int = 1
    var yaw: Float = 0f
    var x: Float = 0f
    var y: Float = 0f
    var z: Float = 0f
  }

  private val highwayAgents = mutableListOf<HighwayAgent>()
  private val cityAgents = mutableListOf<CityAgent>()
  private val ships = mutableListOf<ShipAgent>()

  init {
    val kinds = listOf(
      Triple("vehicles/car_sedan.glb", 8, 9f..14f),
      Triple("vehicles/car_police.glb", 2, 11f..15f),
      Triple("vehicles/car_taxi.glb", 3, 9f..13f),
      Triple("vehicles/rickshaw.glb", 8, 4f..6f),
      Triple("vehicles/cng.glb", 6, 7f..10f),
    )
    for ((path, count, speedRange) in kinds) {
      val model = models[path] ?: continue
      val wheelR = if (path.contains("rickshaw")) 0.37f else 0.33f
      repeat(count) {
        val edgeIdx = rnd.nextInt(RoadNetwork.edgeCount())
        val len = RoadNetwork.edgeLength(edgeIdx)
        val s0 = rnd.nextFloat() * len
        val dirSign = if (rnd.nextBoolean()) 1 else -1
        val sample = RoadNetwork.edgeSampleAt(edgeIdx, s0)
        val agent = HighwayAgent(
          model = model,
          speed = speedRange.start + rnd.nextFloat() * (speedRange.endInclusive - speedRange.start),
          lateral = 2.3f,
          wheelRadius = wheelR,
        )
        agent.edgeIdx = edgeIdx
        agent.s = s0
        agent.dirSign = dirSign
        agent.yaw = sample.yawAB + if (dirSign > 0) 0f else PI.toFloat()
        agent.x = sample.x - sample.px * dirSign * agent.lateral
        agent.z = sample.z - sample.pz * dirSign * agent.lateral
        agent.y = sample.y
        highwayAgents.add(agent)
      }
    }

    val cityKinds = listOf(
      Triple("vehicles/car_sedan.glb", 2, 7f..10f),
      Triple("vehicles/car_taxi.glb", 1, 7f..9f),
      Triple("vehicles/rickshaw.glb", 2, 4f..5.5f),
      Triple("vehicles/cng.glb", 1, 6f..8f),
    )
    val avenues = listOf(-128f, -64f, 0f, 64f, 128f)
    for ((path, count, speedRange) in cityKinds) {
      val model = models[path] ?: continue
      val wheelR = if (path.contains("rickshaw")) 0.37f else 0.33f
      repeat(count) {
        val agent = CityAgent(
          model = model,
          speed = speedRange.start + rnd.nextFloat() * (speedRange.endInclusive - speedRange.start),
          wheelRadius = wheelR,
        )
        agent.avenueX = avenues[rnd.nextInt(avenues.size)]
        agent.z = -170f + rnd.nextFloat() * 340f
        agent.dirZ = if (rnd.nextBoolean()) 1 else -1
        agent.yaw = if (agent.dirZ > 0) 0f else PI.toFloat()
        agent.x = agent.avenueX + if (agent.dirZ > 0) 2.3f else -2.3f
        agent.y = max(TerrainBuilder.heightAt(agent.x, agent.z), -0.6f)
        cityAgents.add(agent)
      }
    }

    buildShip(models["vehicles/ship.glb"], "Meghna", 3f, 0.25f)
    buildShip(models["vehicles/ship.glb"], "Karnaphuli", 2.2f, 0.6f)
  }

  private fun buildShip(model: GlbModel?, riverName: String, speed: Float, phase: Float) {
    if (model == null) return
    val river = GeoMap.rivers.firstOrNull { it.name == riverName } ?: return
    val n = river.points.size
    val xs = FloatArray(n)
    val zs = FloatArray(n)
    for (i in 0 until n) {
      xs[i] = GeoMap.lonToWorldX(river.points[i].second)
      zs[i] = GeoMap.latToWorldZ(river.points[i].first)
    }
    val cum = FloatArray(n)
    for (i in 1 until n) {
      cum[i] = cum[i - 1] + hypot((xs[i] - xs[i - 1]).toDouble(), (zs[i] - zs[i - 1]).toDouble()).toFloat()
    }
    val total = cum[n - 1]
    if (total < 1f) return
    val ship = ShipAgent(model, xs, zs, cum, total, speed)
    ship.s = total * phase
    ship.dir = 1
    placeShip(ship)
    ships.add(ship)
  }

  fun update(dt: Float) {
    for (a in highwayAgents) {
      a.s += a.dirSign * a.speed * dt
      val len = RoadNetwork.edgeLength(a.edgeIdx)
      if (a.s >= len || a.s <= 0f) {
        val atB = a.s >= len
        val next = RoadNetwork.nextEdge(a.edgeIdx, atB, rnd)
        if (next == null) {
          a.dirSign = -a.dirSign
          a.s = a.s.coerceIn(0f, len)
        } else {
          a.edgeIdx = next.first
          a.dirSign = next.second
          a.s = if (a.dirSign > 0) 0f else RoadNetwork.edgeLength(a.edgeIdx)
        }
      }
      val curLen = RoadNetwork.edgeLength(a.edgeIdx)
      val sample = RoadNetwork.edgeSampleAt(a.edgeIdx, a.s)
      a.x = sample.x - sample.px * a.dirSign * a.lateral
      a.z = sample.z - sample.pz * a.dirSign * a.lateral
      a.y = sample.y
      val yawT = sample.yawAB + if (a.dirSign > 0) 0f else PI.toFloat()
      a.yaw = turnToward(a.yaw, yawT, dt * 2.4f)
      val sF = (a.s + a.dirSign * 2.4f).coerceIn(0f, curLen)
      val sB = (a.s - a.dirSign * 2.4f).coerceIn(0f, curLen)
      val yF = RoadNetwork.edgeSampleAt(a.edgeIdx, sF).y
      val yB = RoadNetwork.edgeSampleAt(a.edgeIdx, sB).y
      a.pitchDeg = -Math.toDegrees(atan2((yF - yB).toDouble(), 4.8f).toDouble()).toFloat()
      a.wheelAngle += a.speed * dt / a.wheelRadius
    }

    for (a in cityAgents) {
      a.z += a.dirZ * a.speed * dt
      if (a.z > 186f) { a.z = 186f; a.dirZ = -1 }
      if (a.z < -186f) { a.z = -186f; a.dirZ = 1 }
      a.x = a.avenueX + if (a.dirZ > 0) 2.3f else -2.3f
      val yawT = if (a.dirZ > 0) 0f else PI.toFloat()
      a.yaw = turnToward(a.yaw, yawT, dt * 3.2f)
      a.y = max(TerrainBuilder.heightAt(a.x, a.z), -0.6f)
      a.wheelAngle += a.speed * dt / a.wheelRadius
    }

    for (ship in ships) {
      ship.s += ship.dir * ship.speed * dt
      if (ship.s > ship.total) { ship.s = ship.total; ship.dir = -1 }
      if (ship.s < 0f) { ship.s = 0f; ship.dir = 1 }
      placeShip(ship, dt)
    }
  }

  private fun placeShip(ship: ShipAgent, dt: Float = 0f) {
    val s = ship.s.coerceIn(0f, ship.total)
    var seg = 0
    while (seg < ship.cum.size - 2 && ship.cum[seg + 1] < s) seg++
    val segLen = max(1f, ship.cum[seg + 1] - ship.cum[seg])
    val t = ((s - ship.cum[seg]) / segLen).coerceIn(0f, 1f)
    ship.x = ship.xs[seg] + (ship.xs[seg + 1] - ship.xs[seg]) * t
    ship.z = ship.zs[seg] + (ship.zs[seg + 1] - ship.zs[seg]) * t
    val dx = (ship.xs[seg + 1] - ship.xs[seg]) * ship.dir
    val dz = (ship.zs[seg + 1] - ship.zs[seg]) * ship.dir
    val yawT = atan2(dx, dz)
    ship.yaw = if (dt > 0f) turnToward(ship.yaw, yawT, dt * 0.7f) else yawT
    ship.y = TerrainBuilder.heightAt(ship.x, ship.z) - 0.35f
  }

  fun draw(drawAgent: (model: GlbModel, x: Float, y: Float, z: Float, yawDeg: Float, pitchDeg: Float, wheelAngle: Float) -> Unit) {
    for (a in highwayAgents) {
      drawAgent(a.model, a.x, a.y, a.z, Math.toDegrees(a.yaw.toDouble()).toFloat(), a.pitchDeg, a.wheelAngle)
    }
    for (a in cityAgents) {
      drawAgent(a.model, a.x, a.y, a.z, Math.toDegrees(a.yaw.toDouble()).toFloat(), 0f, a.wheelAngle)
    }
    for (ship in ships) {
      drawAgent(ship.model, ship.x, ship.y, ship.z, Math.toDegrees(ship.yaw.toDouble()).toFloat(), 0f, 0f)
    }
  }

  private fun turnToward(current: Float, target: Float, maxStep: Float): Float {
    val twoPi = (2.0 * PI).toFloat()
    var diff = (target - current) % twoPi
    if (diff > PI) diff -= twoPi
    if (diff < -PI) diff += twoPi
    if (abs(diff) < 1e-6f) return current
    return current + diff.coerceIn(-maxStep, maxStep)
  }
}

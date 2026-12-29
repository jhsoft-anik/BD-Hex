package com.bdhex.game.engine

import com.bdhex.game.world.CityScene
import com.bdhex.game.world.RoadNetwork
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.random.Random

/**
 * Pedestrians strolling the Dhaka avenues (side lanes beside the
 * roads). Straight-line walkers with limb-swing gait, ping-pong at
 * the city ends with a smoothed U-turn.
 */
class PedestrianSystem(models: Map<String, GlbModel>) {

  private val rnd = Random(1234)

  private class Walker(
    val model: GlbModel,
    val speed: Float,
  ) {
    var avenueX: Float = 0f
    var laneOffset: Float = 5.4f
    var z: Float = 0f
    var dirZ: Int = 1
    var yaw: Float = 0f
    var phase: Float = 0f
    var x: Float = 0f
    var y: Float = 0f
  }

  private val walkers = mutableListOf<Walker>()

  init {
    val variants = listOf("characters/person.glb", "characters/person2.glb", "characters/person3.glb")
    val available = variants.mapNotNull { models[it] }
    if (available.isNotEmpty()) {
      repeat(22) {
        val model = available[rnd.nextInt(available.size)]
        val w = Walker(model, 1.3f + rnd.nextFloat() * 0.6f)
        w.avenueX = CityScene.avenueLines[rnd.nextInt(CityScene.avenueLines.size)]
        w.laneOffset = if (rnd.nextBoolean()) 5.4f else -5.4f
        w.z = -180f + rnd.nextFloat() * 360f
        w.dirZ = if (rnd.nextBoolean()) 1 else -1
        w.yaw = if (w.dirZ > 0) 0f else PI.toFloat()
        w.phase = rnd.nextFloat() * 6.28f
        w.x = w.avenueX + w.laneOffset
        w.y = max(RoadNetwork.surfaceHeightAt(w.x, w.z), -0.6f)
        walkers.add(w)
      }
    }
  }

  fun update(dt: Float) {
    for (w in walkers) {
      w.z += w.dirZ * w.speed * dt
      if (w.z > 188f) { w.z = 188f; w.dirZ = -1 }
      if (w.z < -188f) { w.z = -188f; w.dirZ = 1 }
      w.x = w.avenueX + w.laneOffset
      val yawT = if (w.dirZ > 0) 0f else PI.toFloat()
      w.yaw = turnToward(w.yaw, yawT, dt * 2.6f)
      w.y = max(RoadNetwork.surfaceHeightAt(w.x, w.z), -0.6f)
      w.phase += w.speed * dt * 4.4f
    }
  }

  fun draw(playerX: Float, playerZ: Float, drawAgent: (model: GlbModel, x: Float, y: Float, z: Float, yawDeg: Float, pitchDeg: Float, wheelAngle: Float) -> Unit) {
    // Same 350 m draw cull as traffic (walkers beyond it are invisible
    // in fog; skip their GPU draw instead of drawing the whole city).
    val cullD2 = 350f * 350f
    for (w in walkers) {
      val dx = w.x - playerX
      val dz = w.z - playerZ
      if (dx * dx + dz * dz > cullD2) continue
      val bob = abs(kotlin.math.sin(w.phase)) * 0.05f
      drawAgent(w.model, w.x, w.y + bob, w.z, Math.toDegrees(w.yaw.toDouble()).toFloat(), 0f, w.phase)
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

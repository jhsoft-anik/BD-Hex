package com.bdhex.game.world

/**
 * Shared traffic-signal phase clock (14s cycle): state 2 = green,
 * 1 = amber, 0 = red. Renderer bulbs and city traffic agents both
 * read this so they always agree.
 */
object SignalClock {

  private const val CYCLE = 14f

  fun stateAtOffset(offsetSec: Float): Int {
    val elapsed = System.nanoTime() / 1_000_000_000f
    val u = ((elapsed + offsetSec) % CYCLE + CYCLE) % CYCLE
    return when {
      u < 5.9f -> 2
      u < 7.0f -> 1
      else -> 0
    }
  }

  fun nsState(): Int = stateAtOffset(0f)

  fun ewState(): Int = stateAtOffset(7f)
}

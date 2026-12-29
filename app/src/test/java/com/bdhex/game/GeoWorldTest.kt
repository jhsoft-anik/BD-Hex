package com.bdhex.game

import com.bdhex.game.world.CityScene
import com.bdhex.game.world.GeoMap
import com.bdhex.game.world.TerrainBuilder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GeoWorldTest {
  @Test
  fun districtTableHas64Districts() {
    assertEquals(64, GeoMap.districts.size)
  }

  @Test
  fun latLonWorldRoundTrip() {
    for (d in GeoMap.districts) {
      assertEquals(d.lon, GeoMap.worldXToLon(GeoMap.lonToWorldX(d.lon)), 1e-4)
      assertEquals(d.lat, GeoMap.worldZToLat(GeoMap.latToWorldZ(d.lat)), 1e-4)
    }
  }

  @Test
  fun terrainAtCityCentreIsFlatZero() {
    assertEquals(0f, TerrainBuilder.heightAt(0f, 0f), 0.01f)
  }

  @Test
  fun cityHasFinitePlacementsAndColliders() {
    assertTrue(CityScene.placements.size > 1000)
    assertTrue(CityScene.colliders.isNotEmpty())
    assertTrue(
      CityScene.placements.all {
        it.x.isFinite() && it.y.isFinite() && it.z.isFinite() && it.scale > 0f
      },
    )
    assertTrue(
      CityScene.colliders.all {
        it.minX.isFinite() && it.maxX.isFinite() && it.minZ.isFinite() && it.maxZ.isFinite() &&
          it.maxX >= it.minX && it.maxZ >= it.minZ
      },
    )
  }
}

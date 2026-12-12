package com.bdhex.game

import android.opengl.GLSurfaceView
import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.bdhex.game.engine.GameRenderer
import com.bdhex.game.world.GeoMap
import com.bdhex.game.world.TerrainBuilder
import kotlinx.coroutines.delay

class MainActivity : ComponentActivity() {
  private var renderer: GameRenderer? = null
  private val pressedKeys = mutableSetOf<Int>()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContent {
      MaterialTheme {
        val gameRenderer = remember { GameRenderer(applicationContext) }
        renderer = gameRenderer
        var speedKmh by remember { mutableIntStateOf(0) }
        var districtName by remember { mutableStateOf("Dhaka") }
        var miniPlayerX by remember { mutableStateOf(0f) }
        var miniPlayerZ by remember { mutableStateOf(0f) }
        var missionText by remember { mutableStateOf("") }
        var money by remember { mutableIntStateOf(0) }
        var missionTargetX by remember { mutableStateOf(0f) }
        var missionTargetZ by remember { mutableStateOf(0f) }
        var missionHasTarget by remember { mutableStateOf(false) }
        var onFootUi by remember { mutableStateOf(false) }
        var sprintUi by remember { mutableStateOf(false) }
        var menuVisible by remember { mutableStateOf(true) }
        var selectedVariant by remember { mutableIntStateOf(0) }
        var menuOpen by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) {
          while (true) {
            speedKmh = gameRenderer.speedKmh
            districtName = gameRenderer.districtName
            miniPlayerX = gameRenderer.playerX
            miniPlayerZ = gameRenderer.playerZ
            missionText = gameRenderer.missionText
            money = gameRenderer.money
            missionTargetX = gameRenderer.targetX
            missionTargetZ = gameRenderer.targetZ
            missionHasTarget = gameRenderer.hasMissionTarget
            onFootUi = gameRenderer.isOnFoot
            sprintUi = gameRenderer.sprintActiveUi
            selectedVariant = gameRenderer.playerVariantIndex
            delay(150)
          }
        }
        Box(modifier = Modifier.fillMaxSize()) {
          AndroidView(
            factory = { ctx ->
              GLSurfaceView(ctx).apply {
                setEGLContextClientVersion(2)
                setRenderer(gameRenderer)
                renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
              }
            },
            modifier = Modifier.fillMaxSize(),
          )

          // Finger-drag camera orbit (empty screen area).
          Box(
            modifier = Modifier
              .fillMaxSize()
              .pointerInput(Unit) {
                detectDragGestures { change, dragAmount ->
                  gameRenderer.addCameraDrag(dragAmount.x, dragAmount.y)
                  change.consume()
                }
              },
          )

          Surface(
            shape = RoundedCornerShape(14.dp),
            color = Color(0xCC0B1D26),
            modifier = Modifier
              .align(Alignment.TopStart)
              .padding(16.dp),
          ) {
            Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
              Text(
                text = "BD Hex — Bangladesh",
                style = MaterialTheme.typography.titleMedium,
                color = Color.White,
                fontWeight = FontWeight.Bold,
              )
              Text(
                text = "$speedKmh km/h",
                style = MaterialTheme.typography.bodyMedium,
                color = Color(0xFFFFC53D),
                fontWeight = FontWeight.Bold,
              )
              Text(
                text = "📍 $districtName",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFF9FC3D8),
              )
              Text(
                text = missionText,
                style = MaterialTheme.typography.bodySmall,
                color = Color.White,
                fontWeight = FontWeight.SemiBold,
              )
              Text(
                text = "💰 ৳$money",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFF7BE382),
                fontWeight = FontWeight.Bold,
              )
            }
          }

          Surface(
            shape = RoundedCornerShape(14.dp),
            color = Color(0xB30B1D26),
            modifier = Modifier
              .align(Alignment.TopStart)
              .padding(start = 16.dp, top = 118.dp),
          ) {
            Canvas(modifier = Modifier.size(118.dp)) {
              val w = size.width
              val h = size.height
              val scale = minOf(w / 3400f, h / 4150f)
              fun mx(wx: Float) = w / 2f + wx * scale
              fun mz(wz: Float) = h / 2f + wz * scale
              val land = Path()
              TerrainBuilder.borderWorld().forEachIndexed { i, p ->
                if (i == 0) land.moveTo(mx(p.first), mz(p.second)) else land.lineTo(mx(p.first), mz(p.second))
              }
              land.close()
              drawPath(land, color = Color(0xFF356B35))
              drawPath(land, color = Color(0xFFBFE3BF), style = Stroke(width = 1.5f))
              for (river in GeoMap.rivers) {
                val rp = Path()
                river.points.forEachIndexed { i, (lat, lon) ->
                  val px = mx(GeoMap.lonToWorldX(lon))
                  val py = mz(GeoMap.latToWorldZ(lat))
                  if (i == 0) rp.moveTo(px, py) else rp.lineTo(px, py)
                }
                drawPath(rp, color = Color(0xFF6EC3FF), style = Stroke(width = 1.6f))
              }
              for (d in GeoMap.districts) {
                drawCircle(
                  Color(0xCCFFFFFF),
                  radius = 1.4f,
                  center = Offset(mx(GeoMap.lonToWorldX(d.lon)), mz(GeoMap.latToWorldZ(d.lat))),
                )
              }
              val pcx = mx(miniPlayerX)
              val pcy = mz(miniPlayerZ)
              if (missionHasTarget) {
                drawCircle(
                  Color(0xFFFF5252),
                  radius = 3f,
                  center = Offset(mx(missionTargetX), mz(missionTargetZ)),
                )
              }
              drawCircle(Color.White, radius = 5f, center = Offset(pcx, pcy))
              drawCircle(Color(0xFFFFC53D), radius = 3.4f, center = Offset(pcx, pcy))
            }
          }

          Surface(
            shape = RoundedCornerShape(12.dp),
            color = Color(0xCC0B1D26),
            modifier = Modifier
              .align(Alignment.TopEnd)
              .padding(16.dp)
              .clickable { menuOpen = !menuOpen },
          ) {
            Text(
              text = "🗺️ Jela-e Jao",
              color = Color.White,
              style = MaterialTheme.typography.titleSmall,
              fontWeight = FontWeight.Bold,
              modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            )
          }

          if (menuOpen) {
            Surface(
              shape = RoundedCornerShape(14.dp),
              color = Color(0xE60B1D26),
              modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(top = 64.dp, end = 16.dp),
            ) {
              Column(modifier = Modifier.padding(10.dp)) {
                Text(
                  text = "Jela select koro",
                  color = Color.White,
                  style = MaterialTheme.typography.titleMedium,
                  fontWeight = FontWeight.Bold,
                  modifier = Modifier.padding(6.dp),
                )
                LazyColumn(modifier = Modifier.width(270.dp).height(250.dp)) {
                  items(GeoMap.districts.sortedBy { it.name }) { d ->
                    Text(
                      text = d.name,
                      color = Color(0xFFD6EAF5),
                      style = MaterialTheme.typography.bodyMedium,
                      modifier = Modifier
                        .clickable {
                          gameRenderer.teleportTo(
                            GeoMap.lonToWorldX(d.lon),
                            GeoMap.latToWorldZ(d.lat),
                          )
                          menuOpen = false
                        }
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 9.dp),
                    )
                  }
                }
              }
            }
          }

          if (!menuVisible) {
            Surface(
              shape = CircleShape,
              color = Color(0xCC0B1D26),
              modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(top = 64.dp, end = 16.dp)
                .size(46.dp)
                .clickable { gameRenderer.resetCamera() },
            ) {
              Box(contentAlignment = Alignment.Center) {
                Text("🎥", style = MaterialTheme.typography.titleMedium)
              }
            }

            Column(
              modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 14.dp, bottom = 182.dp),
              verticalArrangement = Arrangement.spacedBy(8.dp),
              horizontalAlignment = Alignment.CenterHorizontally,
            ) {
              Surface(
                shape = CircleShape,
                color = Color(0xCC0B1D26),
                modifier = Modifier
                  .size(56.dp)
                  .clickable { gameRenderer.toggleVehicleMode() },
              ) {
                Column(
                  horizontalAlignment = Alignment.CenterHorizontally,
                  verticalArrangement = Arrangement.Center,
                ) {
                  Text(if (onFootUi) "🚕" else "🚶", style = MaterialTheme.typography.titleMedium)
                  Text(if (onFootUi) "ওঠো" else "নামো", color = Color.White, style = MaterialTheme.typography.labelSmall)
                }
              }
              if (!onFootUi) {
                Surface(
                  shape = CircleShape,
                  color = Color(0xCC0B1D26),
                  modifier = Modifier
                    .size(56.dp)
                    .clickable { gameRenderer.playHorn() },
                ) {
                  Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                  ) {
                    Text("🔊", style = MaterialTheme.typography.titleMedium)
                    Text("হর্ন", color = Color.White, style = MaterialTheme.typography.labelSmall)
                  }
                }
              }
              if (onFootUi) {
                Surface(
                  shape = CircleShape,
                  color = if (sprintUi) Color(0xFF2E7D32) else Color(0xCC0B1D26),
                  modifier = Modifier
                    .size(56.dp)
                    .clickable { gameRenderer.toggleSprint() },
                ) {
                  Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                  ) {
                    Text("🏃", style = MaterialTheme.typography.titleMedium)
                    Text("দৌড়", color = Color.White, style = MaterialTheme.typography.labelSmall)
                  }
                }
                Surface(
                  shape = CircleShape,
                  color = Color(0xCC0B1D26),
                  modifier = Modifier
                    .size(56.dp)
                    .clickable { gameRenderer.queueJump() },
                ) {
                  Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                  ) {
                    Text("⬆", color = Color.White, style = MaterialTheme.typography.titleLarge)
                    Text("লাফ", color = Color.White, style = MaterialTheme.typography.labelSmall)
                  }
                }
              }
            }
          }

          if (!menuVisible) {
          Row(
            modifier = Modifier
              .align(Alignment.BottomCenter)
              .fillMaxWidth()
              .padding(20.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Bottom,
          ) {
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
              TouchButton("◀", onPress = { gameRenderer.inputSteer = -1f }, onRelease = { gameRenderer.inputSteer = 0f })
              TouchButton("▶", onPress = { gameRenderer.inputSteer = 1f }, onRelease = { gameRenderer.inputSteer = 0f })
            }
            Column(
              horizontalAlignment = Alignment.End,
              verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
              TouchButton("▲", onPress = { gameRenderer.inputThrottle = 1f }, onRelease = { gameRenderer.inputThrottle = 0f })
              TouchButton("▼", onPress = { gameRenderer.inputThrottle = -1f }, onRelease = { gameRenderer.inputThrottle = 0f })
            }
          }
          }

          if (menuVisible) {
            Box(
              modifier = Modifier
                .fillMaxSize()
                .background(Color(0xF20B1D26)),
              contentAlignment = Alignment.Center,
            ) {
              Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                  "BD HEX",
                  color = Color.White,
                  style = MaterialTheme.typography.displayMedium,
                  fontWeight = FontWeight.Black,
                )
                Text(
                  "বাংলাদেশের ওপেন ওয়ার্ল্ড",
                  color = Color(0xFF9FC3D8),
                  style = MaterialTheme.typography.titleMedium,
                )
                Text(
                  "ক্যারেক্টার বাছাই করো",
                  color = Color.White,
                  style = MaterialTheme.typography.titleMedium,
                  fontWeight = FontWeight.Bold,
                  modifier = Modifier.padding(top = 26.dp),
                )
                Row(
                  horizontalArrangement = Arrangement.spacedBy(14.dp),
                  modifier = Modifier.padding(top = 10.dp),
                ) {
                  listOf(Color(0xFF14685C), Color(0xFF9E2B25), Color(0xFFCC9E26)).forEachIndexed { idx, c ->
                    Surface(
                      shape = CircleShape,
                      color = c,
                      border = if (selectedVariant == idx) BorderStroke(3.dp, Color.White) else null,
                      modifier = Modifier
                        .size(56.dp)
                        .clickable {
                          selectedVariant = idx
                          gameRenderer.setPlayerVariant(idx)
                        },
                    ) { }
                  }
                }
                Surface(
                  shape = RoundedCornerShape(16.dp),
                  color = Color(0xFFFFC53D),
                  modifier = Modifier
                    .padding(top = 30.dp)
                    .clickable { menuVisible = false },
                ) {
                  Text(
                    "▶  খেলা শুরু",
                    color = Color(0xFF0B1D26),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Black,
                    modifier = Modifier.padding(horizontal = 34.dp, vertical = 14.dp),
                  )
                }
                Text(
                  "🚶 নামা/ওঠা · 🏃 দৌড় · 🦘 লাফ — কীবোর্ডে E / Shift / Space",
                  color = Color(0xFF9FC3D8),
                  style = MaterialTheme.typography.bodySmall,
                  modifier = Modifier.padding(top = 16.dp),
                )
              }
            }
          }
        }
      }
    }
  }

  override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
    if (keyCode == KeyEvent.KEYCODE_E && event?.repeatCount == 0) {
      renderer?.toggleVehicleMode()
    }
    if (keyCode == KeyEvent.KEYCODE_SPACE && event?.repeatCount == 0) {
      renderer?.queueJump()
    }
    if (pressedKeys.add(keyCode)) applyKeys()
    return super.onKeyDown(keyCode, event)
  }

  override fun onKeyUp(keyCode: Int, event: KeyEvent?): Boolean {
    pressedKeys.remove(keyCode)
    applyKeys()
    return super.onKeyUp(keyCode, event)
  }

  private fun applyKeys() {
    val r = renderer ?: return
    r.inputSteer = when {
      KeyEvent.KEYCODE_DPAD_LEFT in pressedKeys || KeyEvent.KEYCODE_A in pressedKeys -> -1f
      KeyEvent.KEYCODE_DPAD_RIGHT in pressedKeys || KeyEvent.KEYCODE_D in pressedKeys -> 1f
      else -> 0f
    }
    r.inputThrottle = when {
      KeyEvent.KEYCODE_DPAD_UP in pressedKeys || KeyEvent.KEYCODE_W in pressedKeys -> 1f
      KeyEvent.KEYCODE_DPAD_DOWN in pressedKeys || KeyEvent.KEYCODE_S in pressedKeys -> -1f
      else -> r.inputThrottle
    }
    r.shiftHeld = KeyEvent.KEYCODE_SHIFT_LEFT in pressedKeys || KeyEvent.KEYCODE_SHIFT_RIGHT in pressedKeys
  }
}

@Composable
private fun TouchButton(label: String, onPress: () -> Unit, onRelease: () -> Unit) {
  Box(
    modifier = Modifier
      .size(72.dp)
      .background(Color(0xB30B1D26), CircleShape)
      .pointerInput(label) {
        detectTapGestures(
          onPress = {
            onPress()
            try {
              awaitRelease()
            } finally {
              onRelease()
            }
          },
        )
      },
    contentAlignment = Alignment.Center,
  ) {
    Text(
      text = label,
      color = Color.White,
      style = MaterialTheme.typography.headlineMedium,
      fontWeight = FontWeight.Bold,
    )
  }
}

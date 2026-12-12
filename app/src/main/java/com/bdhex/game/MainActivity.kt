package com.bdhex.game

import android.opengl.GLSurfaceView
import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.bdhex.game.engine.GameRenderer
import com.bdhex.game.world.GeoMap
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
        var menuOpen by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) {
          while (true) {
            speedKmh = gameRenderer.speedKmh
            districtName = gameRenderer.districtName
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

          Surface(
            shape = CircleShape,
            color = Color(0xCC0B1D26),
            modifier = Modifier
              .align(Alignment.BottomEnd)
              .padding(end = 20.dp, bottom = 196.dp)
              .clickable { gameRenderer.resetCamera() },
          ) {
            Text(
              text = "🎥",
              style = MaterialTheme.typography.titleMedium,
              modifier = Modifier.padding(12.dp),
            )
          }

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
      }
    }
  }

  override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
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

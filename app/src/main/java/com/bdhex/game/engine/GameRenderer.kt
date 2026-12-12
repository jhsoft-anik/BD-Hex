package com.bdhex.game.engine

import android.content.Context
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import com.bdhex.game.world.CityScene
import com.bdhex.game.world.GeoMap
import com.bdhex.game.world.RoadNetwork
import com.bdhex.game.world.TerrainBuilder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * P1 Big City renderer: GLB city placements (Kenney tiles, buildings,
 * trees, parked cars) + one drivable taxi with chase camera.
 * Input is written by the Compose touch controls (@Volatile fields).
 */
class GameRenderer(private val appContext: Context) : GLSurfaceView.Renderer {

  @Volatile var inputSteer: Float = 0f
  @Volatile var inputThrottle: Float = 0f
  @Volatile var speedKmh: Int = 0
  @Volatile var districtName: String = "Dhaka"
  @Volatile private var pendingTeleportX: Float = 0f
  @Volatile private var pendingTeleportZ: Float = 0f
  @Volatile private var hasPendingTeleport: Boolean = false

  // Simple colour-shader program for ground + blob shadows.
  private var colorProgram = 0
  private var cPosLoc = -1
  private var cColorLoc = -1
  private var cMvpLoc = -1
  private var groundVbo = 0
  private var groundVertexCount = 0
  private var blobVbo = 0
  private var blobVertexCount = 0
  private var terrainVbo = 0
  private var terrainVertexCount = 0
  private var roadVbo = 0
  private var roadVertexCount = 0

  private lateinit var texturedShader: TexturedShaderProgram
  private var models: Map<String, GlbModel> = emptyMap()
  private var taxiModel: GlbModel? = null
  private var trafficSystem: TrafficSystem? = null

  private val proj = FloatArray(16)
  private val view = FloatArray(16)
  private val modelMat = FloatArray(16)
  private val mvp = FloatArray(16)
  private val tmp = FloatArray(16)
  private val tmp2 = FloatArray(16)

  // Taxi state.
  private var carX = CityScene.TAXI_START_X
  private var carZ = CityScene.TAXI_START_Z
  private var carYaw = 0f
  private var carSpeed = 0f
  private var wheelAngle = 0f
  private var carY = 0f
  private var carPitchDeg = 0f
  private var districtTimer = 0f
  private var camYawOffTarget = 0f
  private var camYawOff = 0f
  private var camHeightOffTarget = 0f
  private var camHeightOff = 0f
  private var curCamYaw = 0f
  private var shake = 0f
  private var shakeTime = 0f

  // Chase camera (smoothed).
  private var camX = 0f
  private var camY = 9f
  private var camZ = -18f
  private var camInit = false

  private var lastNs = 0L

  override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
    GLES20.glEnable(GLES20.GL_DEPTH_TEST)
    GLES20.glDisable(GLES20.GL_CULL_FACE)
    texturedShader = TexturedShaderProgram()
    loadModels()
    buildColorProgram()
    buildGroundAndBlob()
    buildTerrain()
    buildRoads()
    lastNs = System.nanoTime()
  }

  private fun loadModels() {
    val loaded = mutableMapOf<String, GlbModel>()
    for ((path, spec) in CityScene.specs) {
      val model = if (spec.byHeight) {
        GlbModel.loadFromAsset(appContext, path, targetHeight = spec.refHeight, yawCorrectionDeg = spec.yawCorrectionDeg)
      } else {
        GlbModel.loadFromAsset(appContext, path, targetLength = spec.refLength, yawCorrectionDeg = spec.yawCorrectionDeg)
      }
      if (model != null) loaded[path] = model
    }
    models = loaded
    taxiModel = loaded["vehicles/car_taxi.glb"]
    trafficSystem = TrafficSystem(loaded)
  }

  private fun compileShader(type: Int, code: String): Int {
    val shader = GLES20.glCreateShader(type)
    GLES20.glShaderSource(shader, code)
    GLES20.glCompileShader(shader)
    return shader
  }

  private fun buildColorProgram() {
    val vs = compileShader(
      GLES20.GL_VERTEX_SHADER,
      """
      attribute vec3 aPos;
      attribute vec3 aColor;
      uniform mat4 uMvpMatrix;
      varying vec3 vColor;
      void main() {
        gl_Position = uMvpMatrix * vec4(aPos, 1.0);
        vColor = aColor;
      }
      """,
    )
    val fs = compileShader(
      GLES20.GL_FRAGMENT_SHADER,
      """
      precision mediump float;
      varying vec3 vColor;
      void main() { gl_FragColor = vec4(vColor, 1.0); }
      """,
    )
    colorProgram = GLES20.glCreateProgram()
    GLES20.glAttachShader(colorProgram, vs)
    GLES20.glAttachShader(colorProgram, fs)
    GLES20.glBindAttribLocation(colorProgram, 0, "aPos")
    GLES20.glBindAttribLocation(colorProgram, 1, "aColor")
    GLES20.glLinkProgram(colorProgram)
    GLES20.glDeleteShader(vs)
    GLES20.glDeleteShader(fs)
    cPosLoc = GLES20.glGetAttribLocation(colorProgram, "aPos")
    cColorLoc = GLES20.glGetAttribLocation(colorProgram, "aColor")
    cMvpLoc = GLES20.glGetUniformLocation(colorProgram, "uMvpMatrix")
  }

  private fun buildGroundAndBlob() {
    // Ground slab + a subtle darker city block tint grid is handled by tiles;
    // one large ground box is enough under the tile network.
    val verts = mutableListOf<Float>()
    fun box(cx: Float, cy: Float, cz: Float, sx: Float, sy: Float, sz: Float, r: Float, g: Float, b: Float) {
      val x0 = cx - sx / 2; val x1 = cx + sx / 2
      val y0 = cy - sy / 2; val y1 = cy + sy / 2
      val z0 = cz - sz / 2; val z1 = cz + sz / 2
      fun q(
        ax: Float, ay: Float, az: Float, bx: Float, by: Float, bz: Float,
        cx2: Float, cy2: Float, cz2: Float, dx: Float, dy: Float, dz: Float,
        shade: Float,
      ) {
        val cr = r * shade; val cg = g * shade; val cb = b * shade
        verts.addAll(floatArrayOf(ax, ay, az, cr, cg, cb, bx, by, bz, cr, cg, cb, cx2, cy2, cz2, cr, cg, cb).toList())
        verts.addAll(floatArrayOf(ax, ay, az, cr, cg, cb, cx2, cy2, cz2, cr, cg, cb, dx, dy, dz, cr, cg, cb).toList())
      }
      q(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 1.0f)
      q(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0.45f)
      q(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0.85f)
      q(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0.65f)
      q(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 0.75f)
      q(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, 0.55f)
    }
    box(0f, -0.26f, 0f, 440f, 0.5f, 440f, 0.42f, 0.55f, 0.38f)
    val data = verts.toFloatArray()
    groundVertexCount = data.size / 6
    val vbos = IntArray(2)
    GLES20.glGenBuffers(2, vbos, 0)
    groundVbo = vbos[0]
    val buf: FloatBuffer = ByteBuffer.allocateDirect(data.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    buf.put(data).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, groundVbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, data.size * 4, buf, GLES20.GL_STATIC_DRAW)

    // Unit-disc blob shadow (scaled per-entity at draw time).
    val disc = mutableListOf<Float>()
    val segs = 18
    for (i in 0 until segs) {
      val a0 = (2.0 * Math.PI * i / segs).toFloat()
      val a1 = (2.0 * Math.PI * (i + 1) / segs).toFloat()
      disc.addAll(floatArrayOf(0f, 0f, 0f, 0.17f, 0.16f, 0.14f).toList())
      disc.addAll(floatArrayOf(cos(a0), 0f, sin(a0), 0.17f, 0.16f, 0.14f).toList())
      disc.addAll(floatArrayOf(cos(a1), 0f, sin(a1), 0.17f, 0.16f, 0.14f).toList())
    }
    val discData = disc.toFloatArray()
    blobVertexCount = discData.size / 6
    blobVbo = vbos[1]
    val discBuf: FloatBuffer = ByteBuffer.allocateDirect(discData.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    discBuf.put(discData).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, blobVbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, discData.size * 4, discBuf, GLES20.GL_STATIC_DRAW)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  private fun buildTerrain() {
    val mesh = TerrainBuilder.buildMesh()
    terrainVertexCount = mesh.vertexCount
    val vbos = IntArray(1)
    GLES20.glGenBuffers(1, vbos, 0)
    terrainVbo = vbos[0]
    val buf: FloatBuffer = ByteBuffer.allocateDirect(mesh.data.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    buf.put(mesh.data).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, terrainVbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, mesh.data.size * 4, buf, GLES20.GL_STATIC_DRAW)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  private fun buildRoads() {
    val mesh = RoadNetwork.mesh
    roadVertexCount = mesh.vertexCount
    val vbos = IntArray(1)
    GLES20.glGenBuffers(1, vbos, 0)
    roadVbo = vbos[0]
    val buf: FloatBuffer = ByteBuffer.allocateDirect(mesh.data.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    buf.put(mesh.data).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, roadVbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, mesh.data.size * 4, buf, GLES20.GL_STATIC_DRAW)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  /** Queue a teleport to a world position (applied on the GL thread). */
  fun teleportTo(x: Float, z: Float) {
    pendingTeleportX = x
    pendingTeleportZ = z
    hasPendingTeleport = true
  }

  override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
    GLES20.glViewport(0, 0, width, height)
    val aspect = width.toFloat() / maxOf(1, height).toFloat()
    Matrix.perspectiveM(proj, 0, 62f, aspect, 0.5f, 6000f)
  }

  override fun onDrawFrame(gl: GL10?) {
    val now = System.nanoTime()
    val dt = if (lastNs == 0L) 0.016f else ((now - lastNs) / 1_000_000_000f).coerceIn(0.001f, 0.05f)
    lastNs = now
    updateCar(dt)
    trafficSystem?.update(dt)
    checkTrafficCollisions()
    render()
  }

  private fun updateCar(dt: Float) {
    if (hasPendingTeleport) {
      hasPendingTeleport = false
      carX = pendingTeleportX.coerceIn(-1680f, 1680f)
      carZ = pendingTeleportZ.coerceIn(-1980f, 1980f)
      carSpeed = 0f
      carYaw = 0f
      carPitchDeg = 0f
      carY = maxOf(RoadNetwork.surfaceHeightAt(carX, carZ), -0.6f)
      camYawOffTarget = 0f
      camYawOff = 0f
      camHeightOffTarget = 0f
      camHeightOff = 0f
      curCamYaw = 0f
      camInit = false
    }
    val throttle = inputThrottle.coerceIn(-1f, 1f)
    val maxSpeed = 21f
    val target = when {
      throttle > 0.05f -> throttle * maxSpeed
      throttle < -0.05f -> throttle * 8f
      else -> 0f
    }
    carSpeed = carSpeed + (target - carSpeed) * minOf(1f, dt * (if (throttle != 0f) 2.2f else 2.6f))

    val steer = inputSteer.coerceIn(-1f, 1f)
    if (abs(carSpeed) > 0.05f) {
      val speedFactor = 1.8f / (1f + abs(carSpeed) * 0.055f)
      // Reverse flips steering sense, like a real car.
      val steerSign = if (carSpeed < -0.05f) -1f else 1f
      carYaw -= steer * speedFactor * dt * steerSign
    }

    val steps = 3
    val subDt = dt / steps
    for (s in 0 until steps) {
      carX += sin(carYaw) * carSpeed * subDt
      carZ += cos(carYaw) * carSpeed * subDt
      carX = carX.coerceIn(-1680f, 1680f)
      carZ = carZ.coerceIn(-1980f, 1980f)
      pushOutColliders()
    }

    wheelAngle += carSpeed * dt / 0.34f
    taxiModel?.let { if (it.hasWheels) it.updateWheelSpin(wheelAngle) }
    speedKmh = (abs(carSpeed) * 3.6f).toInt()

    // Follow terrain height + pitch (P2 geo map).
    val targetY = maxOf(RoadNetwork.surfaceHeightAt(carX, carZ), -0.6f)
    carY += (targetY - carY) * minOf(1f, dt * 10f)
    val fxh = sin(carYaw)
    val fzh = cos(carYaw)
    val hFront = RoadNetwork.surfaceHeightAt(carX + fxh * 2.4f, carZ + fzh * 2.4f)
    val hBack = RoadNetwork.surfaceHeightAt(carX - fxh * 2.4f, carZ - fzh * 2.4f)
    val pitchTarget = -Math.toDegrees(atan2(hFront - hBack, 4.8f).toDouble()).toFloat()
    carPitchDeg += (pitchTarget - carPitchDeg) * minOf(1f, dt * 6f)

    districtTimer += dt
    if (districtTimer > 0.3f) {
      districtTimer = 0f
      districtName = GeoMap.nearestDistrict(carX, carZ).name
    }

    // Chase camera (smoothed, with finger-orbit offset + bump shake).
    var yawDiff = (camYawOffTarget - camYawOff) % (2f * PI.toFloat())
    if (yawDiff > PI) yawDiff -= 2f * PI.toFloat()
    if (yawDiff < -PI) yawDiff += 2f * PI.toFloat()
    camYawOff += yawDiff * minOf(1f, dt * 10f)
    camHeightOff += (camHeightOffTarget - camHeightOff) * minOf(1f, dt * 8f)
    if (shake > 0f) shake = maxOf(0f, shake - dt * 1.1f)
    shakeTime += dt
    curCamYaw = carYaw + camYawOff
    val fx = sin(curCamYaw)
    val fz = cos(curCamYaw)
    val shakeX = sin(shakeTime * 39f) * shake * 0.16f
    val shakeZ = cos(shakeTime * 47f) * shake * 0.16f
    val desiredX = carX - fx * 11f + shakeX
    val desiredZ = carZ - fz * 11f + shakeZ
    val desiredY = carY + 5.2f + camHeightOff
    if (!camInit) {
      camX = desiredX; camY = desiredY; camZ = desiredZ
      camInit = true
    } else {
      val k = 1f - kotlin.math.exp(-dt * 4.5f)
      camX += (desiredX - camX) * k
      camY += (desiredY - camY) * k
      camZ += (desiredZ - camZ) * k
    }
    val minCamY = TerrainBuilder.heightAt(camX, camZ) + 1.3f
    if (camY < minCamY) camY = minCamY
  }

  /** Finger-drag camera orbit (called from the UI thread). */
  fun addCameraDrag(dxPx: Float, dyPx: Float) {
    camYawOffTarget += dxPx * 0.0045f
    camHeightOffTarget = (camHeightOffTarget - dyPx * 0.035f).coerceIn(-2f, 9f)
  }

  /** Snap the camera back behind the car. */
  fun resetCamera() {
    camYawOffTarget = 0f
    camHeightOffTarget = 0f
  }

  private fun checkTrafficCollisions() {
    val hit = trafficSystem?.collidePlayer(carX, carZ, carYaw, 1.12f) ?: return
    carX += hit.nx * hit.penetration
    carZ += hit.nz * hit.penetration
    carSpeed *= 0.35f
    shake = 0.55f
  }

  private fun pushOutColliders() {
    val radius = 1.15f
    for (c in CityScene.colliders) {
      val closestX = carX.coerceIn(c.minX, c.maxX)
      val closestZ = carZ.coerceIn(c.minZ, c.maxZ)
      val dx = carX - closestX
      val dz = carZ - closestZ
      val d2 = dx * dx + dz * dz
      if (d2 < radius * radius) {
        if (d2 > 1e-6f) {
          val d = sqrt(d2)
          carX = closestX + dx / d * radius
          carZ = closestZ + dz / d * radius
        } else {
          // Centre inside the box: push out along the smallest penetration axis.
          val pushLeft = carX - c.minX
          val pushRight = c.maxX - carX
          val pushNear = carZ - c.minZ
          val pushFar = c.maxZ - carZ
          val m = minOf(pushLeft, pushRight, pushNear, pushFar)
          when (m) {
            pushLeft -> carX = c.minX - radius
            pushRight -> carX = c.maxX + radius
            pushNear -> carZ = c.minZ - radius
            else -> carZ = c.maxZ + radius
          }
        }
        carSpeed *= 0.55f
      }
    }
  }

  private fun render() {
    GLES20.glClearColor(0.36f, 0.62f, 0.78f, 1f)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

    val fx = sin(curCamYaw)
    val fz = cos(curCamYaw)
    Matrix.setLookAtM(
      view, 0,
      camX, camY, camZ,
      carX + fx * 7f, carY + 1.4f, carZ + fz * 7f,
      0f, 1f, 0f,
    )

    // Ground (colour shader)
    GLES20.glUseProgram(colorProgram)
    Matrix.setIdentityM(modelMat, 0)
    Matrix.multiplyMM(mvp, 0, proj, 0, view, 0)
    GLES20.glUniformMatrix4fv(cMvpLoc, 1, false, mvp, 0)
    drawColorVbo(terrainVbo, terrainVertexCount)
    drawColorVbo(roadVbo, roadVertexCount)
    drawColorVbo(groundVbo, groundVertexCount)

    // Blob shadow under the taxi
    drawBlob(carX, carY + 0.06f, carZ, 1.7f)

    // GLB city + taxi (textured shader)
    GLES20.glUseProgram(texturedShader.programId)
    GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
    GLES20.glUniform1i(texturedShader.uTextureLoc, 0)
    GLES20.glUniform3f(texturedShader.uLightDirLoc, 0.35f, 0.75f, 0.45f)
    GLES20.glUniform3f(texturedShader.uSunColorLoc, 1.08f, 1.02f, 0.88f)
    GLES20.glUniform3f(texturedShader.uAmbientColorLoc, 0.42f, 0.46f, 0.48f)
    GLES20.glUniform3f(texturedShader.uFogColorLoc, 0.36f, 0.62f, 0.78f)
    GLES20.glUniform1f(texturedShader.uFogDensityLoc, 0.0006f)
    GLES20.glUniform1f(texturedShader.uEmissiveLoc, 0.03f)

    // Parked cars keep a static wheel pose; traffic/player set their own angle per draw.
    for (carPath in listOf("vehicles/car_taxi.glb", "vehicles/car_sedan.glb", "vehicles/car_police.glb")) {
      models[carPath]?.let { m -> if (m.hasWheels) m.updateWheelSpin(0f) }
    }

    val cullRange = 220f
    for (p in CityScene.placements) {
      val dx = p.x - carX
      val dz = p.z - carZ
      if (dx * dx + dz * dz > cullRange * cullRange) continue
      val model = models[p.assetPath] ?: continue
      drawGlb(model, p.x, p.y, p.z, p.yawDeg, p.scale)
    }

    trafficSystem?.draw { model, x, y, z, yawDeg, pitchDeg, wheel ->
      if (model.hasWheels) model.updateWheelSpin(wheel)
      drawGlb(model, x, y, z, yawDeg, 1f, pitchDeg)
    }

    taxiModel?.let { taxi ->
      if (taxi.hasWheels) taxi.updateWheelSpin(wheelAngle)
      drawGlb(taxi, carX, carY, carZ, Math.toDegrees(carYaw.toDouble()).toFloat(), 1f, carPitchDeg)
    }
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, 0)
  }

  private fun drawGlb(model: GlbModel, x: Float, y: Float, z: Float, yawDeg: Float, scale: Float, pitchDeg: Float = 0f) {
    Matrix.setIdentityM(modelMat, 0)
    Matrix.translateM(modelMat, 0, x, y, z)
    if (abs(yawDeg) > 0.001f) {
      Matrix.rotateM(modelMat, 0, yawDeg, 0f, 1f, 0f)
    }
    if (abs(pitchDeg) > 0.001f) {
      Matrix.rotateM(modelMat, 0, pitchDeg, 1f, 0f, 0f)
    }
    if (abs(scale - 1f) > 0.001f) {
      Matrix.scaleM(modelMat, 0, scale, scale, scale)
    }
    Matrix.multiplyMM(mvp, 0, proj, 0, view, 0)
    Matrix.multiplyMM(tmp, 0, mvp, 0, modelMat, 0)
    GLES20.glUniformMatrix4fv(texturedShader.uMvpLoc, 1, false, tmp, 0)
    GLES20.glUniformMatrix4fv(texturedShader.uModelLoc, 1, false, modelMat, 0)
    model.draw(texturedShader)
  }

  private fun drawColorVbo(vbo: Int, count: Int) {
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vbo)
    if (cPosLoc >= 0) {
      GLES20.glEnableVertexAttribArray(cPosLoc)
      GLES20.glVertexAttribPointer(cPosLoc, 3, GLES20.GL_FLOAT, false, 24, 0)
    }
    if (cColorLoc >= 0) {
      GLES20.glEnableVertexAttribArray(cColorLoc)
      GLES20.glVertexAttribPointer(cColorLoc, 3, GLES20.GL_FLOAT, false, 24, 12)
    }
    GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, count)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  private fun drawBlob(x: Float, y: Float, z: Float, radius: Float) {
    Matrix.setIdentityM(modelMat, 0)
    Matrix.translateM(modelMat, 0, x, y, z)
    Matrix.scaleM(modelMat, 0, radius, 1f, radius)
    Matrix.multiplyMM(tmp, 0, proj, 0, view, 0)
    Matrix.multiplyMM(tmp2, 0, tmp, 0, modelMat, 0)
    GLES20.glUniformMatrix4fv(cMvpLoc, 1, false, tmp2, 0)
    drawColorVbo(blobVbo, blobVertexCount)
  }
}

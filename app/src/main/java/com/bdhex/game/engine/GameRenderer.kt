package com.bdhex.game.engine

import android.content.Context
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import com.bdhex.game.world.CityScene
import com.bdhex.game.world.GeoMap
import com.bdhex.game.world.RoadNetwork
import com.bdhex.game.world.SignalClock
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
  @Volatile var isOnFoot: Boolean = false
  @Volatile var sprintToggle: Boolean = false
  @Volatile var shiftHeld: Boolean = false
  @Volatile var sprintActiveUi: Boolean = false
  private var swimmingNow: Boolean = false
  private var lastDt: Float = 0.016f
  private var footVy: Float = 0f
  private var jumpOffset: Float = 0f
  private var grounded: Boolean = true
  @Volatile private var pendingJump: Boolean = false
  private var onFoot: Boolean = false
  private var footX: Float = 0f
  private var footZ: Float = 0f
  private var footYaw: Float = 0f
  private var footY: Float = 0f
  private var footSpeedNow: Float = 0f
  private var walkPhase: Float = 0f
  @Volatile private var pendingVehicleToggle: Boolean = false
  @Volatile var playerX: Float = 0f
  @Volatile var targetX: Float = 0f
  @Volatile var targetZ: Float = 0f
  @Volatile var hasMissionTarget: Boolean = false
  @Volatile var missionText: String = ""
  @Volatile var money: Int = 0
  @Volatile var playerZ: Float = 0f
  @Volatile private var pendingTeleportX: Float = 0f
  @Volatile private var pendingTeleportZ: Float = 0f
  @Volatile private var hasPendingTeleport: Boolean = false

  // Simple colour-shader program for ground + blob shadows.
  private var colorProgram = 0
  private var cPosLoc = -1
  private var cColorLoc = -1
  private var cMvpLoc = -1
  private var cFogColorLoc = -1
  private var cFogDensityLoc = -1
  // Horizon colour shared by sky dome bottom, clear colour and all fog.
  private val horizonR = 0.78f
  private val horizonG = 0.87f
  private val horizonB = 0.98f
  private val fogDensity = 0.0011f
  private var groundVbo = 0
  private var groundVertexCount = 0
  private var blobVbo = 0
  private var blobVertexCount = 0
  // Soft contact-shadow program (feathered unit disc in blobVbo).
  private var blobProgram = 0
  private var bPosLoc = -1
  private var bMvpLoc = -1
  private var terrainVbo = 0
  private var terrainVertexCount = 0
  private var roadVbo = 0
  private var roadVertexCount = 0
  private var poleVbo = 0
  private var poleVertexCount = 0
  private var bulbVbo = 0
  private var bulbVertexCount = 0
  private var bulbData: FloatArray = FloatArray(0)
  private var lastBulbKey: Int = -1
  private var skyVbo = 0
  private var skyVertexCount = 0
  private var markerVbo = 0
  private var markerVertexCount = 0
  private var soundPool: android.media.SoundPool? = null
  private var engineStreamId: Int = 0
  private var hornId: Int = 0
  private var cashId: Int = 0
  private var pickupId: Int = 0
  private var crashId: Int = 0
  private var splashId: Int = 0
  private var engineId: Int = 0
  private var crashCooldown: Float = 0f
  private var wasSwimming: Boolean = false
  private var prevMoneyMirror: Int = -1
  private var prevMissionStageText: String = ""

  private lateinit var texturedShader: TexturedShaderProgram
  private var models: Map<String, GlbModel> = emptyMap()
  private var taxiModel: GlbModel? = null
  private var playerModel: GlbModel? = null
  private var playerVariants: List<GlbModel> = emptyList()
  @Volatile var playerVariantIndex: Int = 0
  private var pedestrianSystem: PedestrianSystem? = null
  private var trafficSystem: TrafficSystem? = null
  private var missionSystem: MissionSystem? = null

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
    buildBlobProgram()
    buildGroundAndBlob()
    buildTerrain()
    buildRoads()
    buildTrafficLights()
    buildMissionMarker()
    buildSky()
    initSounds()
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
    playerVariants = listOfNotNull(
      loaded["characters/biz.glb"],
      loaded["characters/casual2.glb"],
      loaded["characters/farmer.glb"],
    )
    val savedVariant = appContext.getSharedPreferences("bdhex_game", Context.MODE_PRIVATE).getInt("variant", 0)
    playerVariantIndex = savedVariant.coerceIn(0, maxOf(0, playerVariants.size - 1))
    playerModel = playerVariants.getOrNull(playerVariantIndex)
    trafficSystem = TrafficSystem(loaded)
    missionSystem = MissionSystem(appContext)
    pedestrianSystem = PedestrianSystem(loaded)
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
      varying float vViewDist;
      void main() {
        vec4 clipPos = uMvpMatrix * vec4(aPos, 1.0);
        gl_Position = clipPos;
        vColor = aColor;
        vViewDist = clipPos.w;
      }
      """,
    )
    val fs = compileShader(
      GLES20.GL_FRAGMENT_SHADER,
      """
      precision mediump float;
      varying vec3 vColor;
      varying float vViewDist;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      void main() {
        float fogDist = max(vViewDist, 0.0) * uFogDensity;
        float fogFactor = clamp(1.0 - exp(-(fogDist * fogDist)), 0.0, 1.0);
        gl_FragColor = vec4(mix(vColor, uFogColor, fogFactor), 1.0);
      }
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
    cFogColorLoc = GLES20.glGetUniformLocation(colorProgram, "uFogColor")
    cFogDensityLoc = GLES20.glGetUniformLocation(colorProgram, "uFogDensity")
  }

  /** Feathered contact-shadow shader for the unit disc in [blobVbo]. */
  private fun buildBlobProgram() {
    val vs = compileShader(
      GLES20.GL_VERTEX_SHADER,
      """
      attribute vec3 aPos;
      uniform mat4 uMvpMatrix;
      varying vec2 vLocal;
      void main() {
        gl_Position = uMvpMatrix * vec4(aPos, 1.0);
        vLocal = aPos.xz;
      }
      """,
    )
    val fs = compileShader(
      GLES20.GL_FRAGMENT_SHADER,
      """
      precision mediump float;
      varying vec2 vLocal;
      void main() {
        float d = length(vLocal);
        float a = (1.0 - smoothstep(0.45, 1.0, d)) * 0.42;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vec3(0.03, 0.03, 0.035), a);
      }
      """,
    )
    blobProgram = GLES20.glCreateProgram()
    GLES20.glAttachShader(blobProgram, vs)
    GLES20.glAttachShader(blobProgram, fs)
    GLES20.glBindAttribLocation(blobProgram, 0, "aPos")
    GLES20.glLinkProgram(blobProgram)
    GLES20.glDeleteShader(vs)
    GLES20.glDeleteShader(fs)
    bPosLoc = GLES20.glGetAttribLocation(blobProgram, "aPos")
    bMvpLoc = GLES20.glGetUniformLocation(blobProgram, "uMvpMatrix")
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

  private fun buildSky() {
    // Gradient sky dome (colour shader, horizontal ring bands).
    // Bottom band = fog/horizon colour exactly, so fogged terrain,
    // sky and clear colour meet with no visible seam. Every ring is
    // blue (B > G > R); no green anywhere in the sky.
    val rings = listOf(
      Triple(-60f, 4600f, floatArrayOf(horizonR, horizonG, horizonB)),
      Triple(140f, 4600f, floatArrayOf(horizonR, horizonG, horizonB)),
      Triple(420f, 4500f, floatArrayOf(0.62f, 0.77f, 0.94f)),
      Triple(900f, 4300f, floatArrayOf(0.47f, 0.68f, 0.92f)),
      Triple(1600f, 3800f, floatArrayOf(0.36f, 0.61f, 0.90f)),
      Triple(2500f, 2600f, floatArrayOf(0.28f, 0.55f, 0.88f)),
    )
    val segs = 28
    val verts = mutableListOf<Float>()
    fun vert(x: Float, y: Float, z: Float, c: FloatArray) {
      verts.add(x); verts.add(y); verts.add(z); verts.add(c[0]); verts.add(c[1]); verts.add(c[2])
    }
    fun ringPoint(ring: Int, i: Int): Triple<Float, Float, Float> {
      val (y, r, _) = rings[ring]
      val a = (2.0 * Math.PI * i / segs).toFloat()
      return Triple(cos(a) * r, y, sin(a) * r)
    }
    for (ring in 0 until rings.size - 1) {
      val c0 = rings[ring].third
      val c1 = rings[ring + 1].third
      for (i in 0 until segs) {
        val p00 = ringPoint(ring, i)
        val p01 = ringPoint(ring, i + 1)
        val p10 = ringPoint(ring + 1, i)
        val p11 = ringPoint(ring + 1, i + 1)
        vert(p00.first, p00.second, p00.third, c0)
        vert(p01.first, p01.second, p01.third, c0)
        vert(p11.first, p11.second, p11.third, c1)
        vert(p00.first, p00.second, p00.third, c0)
        vert(p11.first, p11.second, p11.third, c1)
        vert(p10.first, p10.second, p10.third, c1)
      }
    }
    val topC = rings.last().third
    val topY = rings.last().first
    for (i in 0 until segs) {
      val p0 = ringPoint(rings.size - 1, i)
      val p1 = ringPoint(rings.size - 1, i + 1)
      vert(0f, topY + 500f, 0f, topC)
      vert(p0.first, p0.second, p0.third, topC)
      vert(p1.first, p1.second, p1.third, topC)
    }
    val data = verts.toFloatArray()
    skyVertexCount = data.size / 6
    val vbos = IntArray(1)
    GLES20.glGenBuffers(1, vbos, 0)
    skyVbo = vbos[0]
    val buf: FloatBuffer = ByteBuffer.allocateDirect(data.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    buf.put(data).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, skyVbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, data.size * 4, buf, GLES20.GL_STATIC_DRAW)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  private fun initSounds() {
    val attrs = android.media.AudioAttributes.Builder()
      .setUsage(android.media.AudioAttributes.USAGE_GAME)
      .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val pool = android.media.SoundPool.Builder()
      .setMaxStreams(6)
      .setAudioAttributes(attrs)
      .build()
    soundPool = pool
    fun load(name: String): Int {
      return try {
        val afd = appContext.assets.openFd("sounds/$name.wav")
        val id = pool.load(afd.fileDescriptor, afd.startOffset, afd.length, 1)
        afd.close()
        id
      } catch (e: Exception) {
        0
      }
    }
    hornId = load("horn")
    cashId = load("cash")
    pickupId = load("pickup")
    crashId = load("crash")
    splashId = load("splash")
    engineId = load("engine")
    if (engineId > 0) {
      engineStreamId = pool.play(engineId, 0.12f, 0.12f, 1, -1, 1f)
    }
  }

  private fun playSound(id: Int, volume: Float = 0.6f) {
    if (id > 0) soundPool?.play(id, volume, volume, 1, 0, 1f)
  }

  fun playHorn() {
    playSound(hornId, 0.8f)
  }

  private fun buildTrafficLights() {
    val verts = mutableListOf<Float>()
    fun vert(x: Float, y: Float, z: Float, r: Float, g: Float, b: Float) {
      verts.add(x); verts.add(y); verts.add(z); verts.add(r); verts.add(g); verts.add(b)
    }
    fun quad(
      ax: Float, ay: Float, az: Float, bx: Float, by: Float, bz: Float,
      cx: Float, cy: Float, cz: Float, dx: Float, dy: Float, dz: Float,
      r: Float, g: Float, b: Float,
    ) {
      vert(ax, ay, az, r, g, b); vert(bx, by, bz, r, g, b); vert(cx, cy, cz, r, g, b)
      vert(ax, ay, az, r, g, b); vert(cx, cy, cz, r, g, b); vert(dx, dy, dz, r, g, b)
    }
    fun obox(cx: Float, yBase: Float, cz: Float, yawDeg: Float, sx: Float, sy: Float, sz: Float, r: Float, g: Float, b: Float) {
      val a = Math.toRadians(yawDeg.toDouble()).toFloat()
      val ca = cos(a)
      val sa = sin(a)
      fun corner(lx: Float, ly: Float, lz: Float): FloatArray =
        floatArrayOf(cx + lx * ca + lz * sa, yBase + ly, cz - lx * sa + lz * ca)
      val hx = sx / 2
      val hz = sz / 2
      val cs = listOf(
        corner(-hx, 0f, -hz), corner(hx, 0f, -hz), corner(hx, 0f, hz), corner(-hx, 0f, hz),
        corner(-hx, sy, -hz), corner(hx, sy, -hz), corner(hx, sy, hz), corner(-hx, sy, hz),
      )
      fun face(i1: Int, i2: Int, i3: Int, i4: Int, shade: Float) {
        val p1 = cs[i1]; val p2 = cs[i2]; val p3 = cs[i3]; val p4 = cs[i4]
        quad(
          p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
          p3[0], p3[1], p3[2], p4[0], p4[1], p4[2],
          r * shade, g * shade, b * shade,
        )
      }
      face(4, 5, 1, 0, 0.62f)
      face(5, 6, 2, 1, 0.8f)
      face(6, 7, 3, 2, 0.95f)
      face(7, 4, 0, 3, 0.72f)
      face(4, 7, 6, 5, 1.0f)
    }
    for (pole in CityScene.trafficPoles) {
      obox(pole.x, 0f, pole.z, pole.yawDeg, 0.16f, 5.2f, 0.16f, 0.32f, 0.33f, 0.35f)
      obox(pole.x, 3.9f, pole.z, pole.yawDeg, 0.38f, 1.05f, 0.26f, 0.07f, 0.07f, 0.08f)
    }
    val data = verts.toFloatArray()
    poleVertexCount = data.size / 6
    val vbos = IntArray(2)
    GLES20.glGenBuffers(2, vbos, 0)
    poleVbo = vbos[0]
    val buf: FloatBuffer = ByteBuffer.allocateDirect(data.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    buf.put(data).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, poleVbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, data.size * 4, buf, GLES20.GL_STATIC_DRAW)
    bulbVbo = vbos[1]
    bulbData = FloatArray(CityScene.trafficPoles.size * 3 * 36)
    bulbVertexCount = CityScene.trafficPoles.size * 3 * 6
    val bbuf: FloatBuffer = ByteBuffer.allocateDirect(bulbData.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    bbuf.put(bulbData).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, bulbVbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, bulbData.size * 4, bbuf, GLES20.GL_DYNAMIC_DRAW)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
    lastBulbKey = -1
  }

  /** Refills the bulb colours when the signal phase changes (every 0.5s check). */
  private fun updateTrafficLights() {
    if (bulbVbo == 0 || bulbData.isEmpty()) return
    val elapsed = System.nanoTime() / 1_000_000_000f
    val key = (elapsed / 0.5f).toInt() % 28
    if (key == lastBulbKey) return
    lastBulbKey = key
    val nsState = SignalClock.nsState()
    val ewState = SignalClock.ewState()
    val litColors = listOf(
      floatArrayOf(1f, 0.16f, 0.1f),
      floatArrayOf(1f, 0.72f, 0.14f),
      floatArrayOf(0.16f, 0.95f, 0.32f),
    )
    val darkColors = listOf(
      floatArrayOf(0.28f, 0.07f, 0.06f),
      floatArrayOf(0.28f, 0.2f, 0.05f),
      floatArrayOf(0.06f, 0.24f, 0.09f),
    )
    var o = 0
    for (pole in CityScene.trafficPoles) {
      val lit = if (pole.northSouth) nsState else ewState
      val yawR = Math.toRadians(pole.yawDeg.toDouble()).toFloat()
      val fx = sin(yawR)
      val fz = cos(yawR)
      val rx = fz
      val rz = -fx
      val cxp = pole.x + fx * 0.17f
      val czp = pole.z + fz * 0.17f
      for (bi in 0..2) {
        val cy = 4.755f - bi * 0.33f
        val col = if (bi == lit) litColors[bi] else darkColors[bi]
        val hw = 0.115f
        val hh = 0.115f
        val x1 = cxp - rx * hw
        val z1 = czp - rz * hw
        val x2 = cxp + rx * hw
        val z2 = czp + rz * hw
        fun v(x: Float, y: Float, z: Float) {
          bulbData[o++] = x; bulbData[o++] = y; bulbData[o++] = z
          bulbData[o++] = col[0]; bulbData[o++] = col[1]; bulbData[o++] = col[2]
        }
        v(x1, cy - hh, z1); v(x2, cy - hh, z2); v(x2, cy + hh, z2)
        v(x1, cy - hh, z1); v(x2, cy + hh, z2); v(x1, cy + hh, z1)
      }
    }
    val buf: FloatBuffer = ByteBuffer.allocateDirect(bulbData.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    buf.put(bulbData).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, bulbVbo)
    GLES20.glBufferSubData(GLES20.GL_ARRAY_BUFFER, 0, bulbData.size * 4, buf)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  private fun buildMissionMarker() {
    val top = floatArrayOf(0f, 1.6f, 0f)
    val bot = floatArrayOf(0f, -1.6f, 0f)
    val eq = listOf(
      floatArrayOf(0.9f, 0f, 0f), floatArrayOf(0f, 0f, 0.9f),
      floatArrayOf(-0.9f, 0f, 0f), floatArrayOf(0f, 0f, -0.9f),
    )
    val verts = mutableListOf<Float>()
    fun tri(a: FloatArray, b: FloatArray, c: FloatArray) {
      for (p in listOf(a, b, c)) {
        verts.add(p[0]); verts.add(p[1]); verts.add(p[2])
        verts.add(1f); verts.add(0.55f); verts.add(0.12f)
      }
    }
    for (i in 0..3) {
      val e1 = eq[i]
      val e2 = eq[(i + 1) % 4]
      tri(top, e1, e2)
      tri(bot, e2, e1)
    }
    val data = verts.toFloatArray()
    markerVertexCount = data.size / 6
    val vbos = IntArray(1)
    GLES20.glGenBuffers(1, vbos, 0)
    markerVbo = vbos[0]
    val buf: FloatBuffer = ByteBuffer.allocateDirect(data.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    buf.put(data).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, markerVbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, data.size * 4, buf, GLES20.GL_STATIC_DRAW)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  private fun drawMissionMarker() {
    val m = missionSystem ?: return
    if (!m.hasTarget || markerVbo == 0) return
    val t = System.nanoTime() / 1_000_000_000f
    val gy = RoadNetwork.surfaceHeightAt(m.markerX(), m.markerZ())
    val y = gy + 8f + sin(t * 2.2f) * 0.9f
    Matrix.setIdentityM(modelMat, 0)
    Matrix.translateM(modelMat, 0, m.markerX(), y, m.markerZ())
    Matrix.rotateM(modelMat, 0, (t * 90f) % 360f, 0f, 1f, 0f)
    Matrix.multiplyMM(tmp, 0, proj, 0, view, 0)
    Matrix.multiplyMM(tmp2, 0, tmp, 0, modelMat, 0)
    GLES20.glUniformMatrix4fv(cMvpLoc, 1, false, tmp2, 0)
    // Keep the mission marker visible from far away (no fog on it).
    GLES20.glUniform1f(cFogDensityLoc, 0f)
    drawColorVbo(markerVbo, markerVertexCount)
    GLES20.glUniform1f(cFogDensityLoc, fogDensity)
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
    if (crashCooldown > 0f) crashCooldown -= dt
    lastDt = dt
    updateCar(dt)
    trafficSystem?.update(dt)
    pedestrianSystem?.update(dt)
    missionSystem?.update(if (onFoot) footX else carX, if (onFoot) footZ else carZ)
    missionSystem?.let {
      targetX = it.markerX()
      targetZ = it.markerZ()
      hasMissionTarget = it.hasTarget
      missionText = it.text
      money = it.money
      if (prevMoneyMirror >= 0 && it.money > prevMoneyMirror) playSound(cashId, 0.7f)
      if ((prevMissionStageText.startsWith("📦") || prevMissionStageText.startsWith("🆘")) && it.text.startsWith("🚚")) {
        playSound(pickupId, 0.7f)
      }
      prevMoneyMirror = it.money
      prevMissionStageText = it.text
    }
    checkTrafficCollisions()
    render()
  }

  private fun selectPlayerClip(model: GlbModel): String? {
    val names = model.animNames
    fun find(vararg keys: String): String? {
      for (k in keys) {
        names.firstOrNull { it.contains(k, ignoreCase = true) }?.let { return it }
      }
      return null
    }
    return when {
      swimmingNow -> find("Swim") ?: find("Walk")
      !grounded -> find("Jump") ?: find("Run") ?: find("Walk")
      abs(footSpeedNow) > 6.5f -> find("Run") ?: find("Walk")
      abs(footSpeedNow) > 0.1f -> find("Walk")
      else -> find("Idle_Neutral") ?: find("Idle")
    }
  }

  /** Queue enter/exit car (called from the UI thread). */
  fun toggleVehicleMode() {
    pendingVehicleToggle = true
  }

  fun toggleSprint() {
    sprintToggle = !sprintToggle
  }

  fun queueJump() {
    pendingJump = true
  }

  fun setPlayerVariant(index: Int) {
    if (index in playerVariants.indices) {
      playerVariantIndex = index
      playerModel = playerVariants[index]
      appContext.getSharedPreferences("bdhex_game", Context.MODE_PRIVATE)
        .edit().putInt("variant", index).apply()
    }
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
      footX = carX
      footZ = carZ
      footYaw = carYaw
      footY = carY
    }
    if (pendingVehicleToggle) {
      pendingVehicleToggle = false
      if (onFoot) {
        val dxc = footX - carX
        val dzc = footZ - carZ
        if (sqrt(dxc * dxc + dzc * dzc) < 4.5f) {
          onFoot = false
          isOnFoot = false
          carYaw = footYaw
          carSpeed = 0f
        }
      } else {
        onFoot = true
        isOnFoot = true
        val lx = cos(carYaw)
        val lz = -sin(carYaw)
        footX = carX + lx * 2.1f
        footZ = carZ + lz * 2.1f
        footYaw = carYaw
        footY = RoadNetwork.surfaceHeightAt(footX, footZ)
        camYawOffTarget = 0f
        camHeightOffTarget = 0f
      }
    }
    if (onFoot) {
      updateFoot(dt)
      updateEntityCamera(dt)
      return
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
    if (engineStreamId > 0) {
      val rate = (0.7f + abs(carSpeed) / 21f * 0.9f).coerceIn(0.6f, 1.8f)
      soundPool?.setRate(engineStreamId, rate)
      soundPool?.setVolume(engineStreamId, 0.12f, 0.12f)
    }
    playerX = carX
    playerZ = carZ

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

    updateEntityCamera(dt)
  }

  private fun updateFoot(dt: Float) {
    val throttle = inputThrottle.coerceIn(-1f, 1f)
    val steer = inputSteer.coerceIn(-1f, 1f)
    footYaw -= steer * 2.2f * dt
    val groundH = RoadNetwork.surfaceHeightAt(footX, footZ)
    val riverD = TerrainBuilder.riverDistanceAt(footX, footZ)
    val swimming = (riverD < 9f && groundH < 0.3f) || groundH < -0.5f
    val sprintingNow = (sprintToggle || shiftHeld) && !swimming
    val fwdMax = if (swimming) 2.4f else if (sprintingNow) 9.5f else 4.6f
    val speed = when {
      throttle > 0.05f -> throttle * fwdMax
      throttle < -0.05f -> throttle * 2.0f
      else -> 0f
    }
    sprintActiveUi = sprintingNow
    swimmingNow = swimming
    footSpeedNow = speed
    // Jump physics (grounded only, not while swimming).
    if (pendingJump) {
      pendingJump = false
      if (grounded && !swimming) {
        footVy = 7.2f
        grounded = false
      }
    }
    if (!grounded) {
      footVy -= 22f * dt
      jumpOffset += footVy * dt
      if (jumpOffset <= 0f) {
        jumpOffset = 0f
        footVy = 0f
        grounded = true
      }
    }
    val steps = 2
    val subDt = dt / steps
    for (s in 0 until steps) {
      footX += sin(footYaw) * speed * subDt
      footZ += cos(footYaw) * speed * subDt
      footX = footX.coerceIn(-1680f, 1680f)
      footZ = footZ.coerceIn(-1980f, 1980f)
      val pushed = pushOutCore(footX, footZ, 0.45f)
      footX = pushed[0]
      footZ = pushed[1]
    }
    val groundNow = RoadNetwork.surfaceHeightAt(footX, footZ)
    footY = if (swimming) {
      val waterY = if (riverD < 20f) maxOf(groundNow, 0.35f) else -1.9f
      waterY - 0.55f
    } else {
      maxOf(groundNow, -0.6f)
    }
    if (swimming && !wasSwimming) playSound(splashId, 0.7f)
    wasSwimming = swimming
    walkPhase += abs(speed) * dt * 4.4f
    speedKmh = (abs(speed) * 3.6f).toInt()
    if (engineStreamId > 0) soundPool?.setVolume(engineStreamId, 0f, 0f)
    playerX = footX
    playerZ = footZ
    districtTimer += dt
    if (districtTimer > 0.3f) {
      districtTimer = 0f
      districtName = GeoMap.nearestDistrict(footX, footZ).name
    }
  }

  private fun updateEntityCamera(dt: Float) {
    val entX = if (onFoot) footX else carX
    val entZ = if (onFoot) footZ else carZ
    val entYaw = if (onFoot) footYaw else carYaw
    val entY = if (onFoot) footY else carY
    val backDist = if (onFoot) 5.2f else 11f
    val upDist = if (onFoot) 2.6f else 5.2f
    var yawDiff = (camYawOffTarget - camYawOff) % (2f * PI.toFloat())
    if (yawDiff > PI) yawDiff -= 2f * PI.toFloat()
    if (yawDiff < -PI) yawDiff += 2f * PI.toFloat()
    camYawOff += yawDiff * minOf(1f, dt * 10f)
    camHeightOff += (camHeightOffTarget - camHeightOff) * minOf(1f, dt * 8f)
    if (shake > 0f) shake = maxOf(0f, shake - dt * 1.1f)
    shakeTime += dt
    curCamYaw = entYaw + camYawOff
    val fx = sin(curCamYaw)
    val fz = cos(curCamYaw)
    val shakeX = sin(shakeTime * 39f) * shake * 0.16f
    val shakeZ = cos(shakeTime * 47f) * shake * 0.16f
    val desiredX = entX - fx * backDist + shakeX
    val desiredZ = entZ - fz * backDist + shakeZ
    val desiredY = entY + upDist + camHeightOff * (if (onFoot) 0.5f else 1f)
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
    camYawOffTarget -= dxPx * 0.0045f
    camHeightOffTarget = (camHeightOffTarget - dyPx * 0.035f).coerceIn(-2f, 9f)
  }

  /** Snap the camera back behind the car. */
  fun resetCamera() {
    camYawOffTarget = 0f
    camHeightOffTarget = 0f
  }

  private fun checkTrafficCollisions() {
    val ex = if (onFoot) footX else carX
    val ez = if (onFoot) footZ else carZ
    val eyaw = if (onFoot) footYaw else carYaw
    val pr = if (onFoot) 0.42f else 1.12f
    val phl = if (onFoot) 0f else 1.15f
    val hit = trafficSystem?.collidePlayer(ex, ez, eyaw, pr, phl) ?: return
    if (onFoot) {
      footX += hit.nx * hit.penetration
      footZ += hit.nz * hit.penetration
      shake = 0.3f
    } else {
      carX += hit.nx * hit.penetration
      carZ += hit.nz * hit.penetration
      carSpeed *= 0.35f
      shake = 0.55f
    }
    if (crashCooldown <= 0f) {
      playSound(crashId, 0.7f)
      crashCooldown = 0.45f
    }
  }

  /** Pushes a point out of all AABBs; returns corrected (x, z). */
  private fun pushOutCore(xIn: Float, zIn: Float, radius: Float): FloatArray {
    var x = xIn
    var z = zIn
    for (c in CityScene.colliders) {
      val closestX = x.coerceIn(c.minX, c.maxX)
      val closestZ = z.coerceIn(c.minZ, c.maxZ)
      val dx = x - closestX
      val dz = z - closestZ
      val d2 = dx * dx + dz * dz
      if (d2 < radius * radius) {
        if (d2 > 1e-6f) {
          val d = sqrt(d2)
          x = closestX + dx / d * radius
          z = closestZ + dz / d * radius
        } else {
          // Centre inside the box: push out along the smallest penetration axis.
          val pushLeft = x - c.minX
          val pushRight = c.maxX - x
          val pushNear = z - c.minZ
          val pushFar = c.maxZ - z
          val m = minOf(pushLeft, pushRight, pushNear, pushFar)
          when (m) {
            pushLeft -> x = c.minX - radius
            pushRight -> x = c.maxX + radius
            pushNear -> z = c.minZ - radius
            else -> z = c.maxZ + radius
          }
        }
      }
    }
    return floatArrayOf(x, z)
  }

  private fun pushOutColliders() {
    val beforeX = carX
    val beforeZ = carZ
    val pushed = pushOutCore(carX, carZ, 1.15f)
    if (pushed[0] != beforeX || pushed[1] != beforeZ) carSpeed *= 0.55f
    carX = pushed[0]
    carZ = pushed[1]
  }

  private fun render() {
    GLES20.glClearColor(horizonR, horizonG, horizonB, 1f)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

    val fx = sin(curCamYaw)
    val fz = cos(curCamYaw)
    val entX = if (onFoot) footX else carX
    val entZ = if (onFoot) footZ else carZ
    val entY = if (onFoot) footY else carY
    val lookAhead = if (onFoot) 0f else 7f
    val lookUp = if (onFoot) 1.2f else 1.4f
    Matrix.setLookAtM(
      view, 0,
      camX, camY, camZ,
      entX + fx * lookAhead, entY + lookUp, entZ + fz * lookAhead,
      0f, 1f, 0f,
    )

    // Sky dome first, centred on the camera so it never clips or
    // disappears when the player is far from the origin. Exempt from
    // fog (at ~4.6 km fog would wash the gradient to one flat colour);
    // its bottom band is the horizon colour, matching fog + clear.
    GLES20.glUseProgram(colorProgram)
    Matrix.setIdentityM(modelMat, 0)
    Matrix.translateM(modelMat, 0, camX, 0f, camZ)
    Matrix.multiplyMM(mvp, 0, proj, 0, view, 0)
    Matrix.multiplyMM(tmp, 0, mvp, 0, modelMat, 0)
    GLES20.glUniformMatrix4fv(cMvpLoc, 1, false, tmp, 0)
    GLES20.glUniform3f(cFogColorLoc, horizonR, horizonG, horizonB)
    GLES20.glUniform1f(cFogDensityLoc, 0f)
    drawColorVbo(skyVbo, skyVertexCount)

    // Terrain/roads fade to the horizon colour with distance, so the
    // distant green land melts into pale blue instead of running sharp
    // green into the sky. (The colour-shader fog uniforms were defined
    // but never set before, so this fog never actually applied.)
    Matrix.setIdentityM(modelMat, 0)
    Matrix.multiplyMM(mvp, 0, proj, 0, view, 0)
    GLES20.glUniformMatrix4fv(cMvpLoc, 1, false, mvp, 0)
    GLES20.glUniform1f(cFogDensityLoc, fogDensity)
    drawColorVbo(terrainVbo, terrainVertexCount)
    drawColorVbo(roadVbo, roadVertexCount)
    drawColorVbo(poleVbo, poleVertexCount)
    updateTrafficLights()
    drawColorVbo(bulbVbo, bulbVertexCount)
    drawMissionMarker()
    drawColorVbo(groundVbo, groundVertexCount)

    // Soft contact shadows grounding the hero entities. This engine
    // has no shadow maps; a feathered blob (alpha falloff in the blob
    // shader) grounds the car/character without the hard black-disc
    // look the old solid blob had.
    val taxiGroundY = if (onFoot) maxOf(RoadNetwork.surfaceHeightAt(carX, carZ), -0.6f) else carY
    drawBlobShadow(
      carX, taxiGroundY + 0.04f, carZ,
      Math.toDegrees(carYaw.toDouble()).toFloat(), 1.25f, 2.5f,
    )
    if (onFoot && !swimmingNow) {
      val footGroundY = maxOf(RoadNetwork.surfaceHeightAt(footX, footZ), -0.6f)
      drawBlobShadow(
        footX, footGroundY + 0.04f, footZ,
        Math.toDegrees(footYaw.toDouble()).toFloat(), 0.5f, 0.5f,
      )
    }

    // GLB city + taxi (textured shader)
    GLES20.glUseProgram(texturedShader.programId)
    GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
    GLES20.glUniform1i(texturedShader.uTextureLoc, 0)
    GLES20.glUniform3f(texturedShader.uLightDirLoc, 0.35f, 0.75f, 0.45f)
    GLES20.glUniform3f(texturedShader.uSunColorLoc, 1.08f, 1.02f, 0.88f)
    GLES20.glUniform3f(texturedShader.uAmbientColorLoc, 0.42f, 0.46f, 0.48f)
    GLES20.glUniform3f(texturedShader.uFogColorLoc, horizonR, horizonG, horizonB)
    GLES20.glUniform1f(texturedShader.uFogDensityLoc, fogDensity)
    GLES20.glUniform1f(texturedShader.uEmissiveLoc, 0.03f)

    // Parked cars keep a static wheel pose; traffic/player set their own angle per draw.
    for (carPath in listOf("vehicles/car_taxi.glb", "vehicles/car_sedan.glb", "vehicles/car_police.glb")) {
      models[carPath]?.let { m -> if (m.hasWheels) m.updateWheelSpin(0f) }
    }

    // Cull around the entity the camera follows (foot when on foot,
    // not the parked car — otherwise nearby buildings vanish while
    // walking away from the car).
    val cullRange = 220f
    for (p in CityScene.placements) {
      val dx = p.x - entX
      val dz = p.z - entZ
      if (dx * dx + dz * dz > cullRange * cullRange) continue
      val model = models[p.assetPath] ?: continue
      drawGlb(model, p.x, p.y, p.z, p.yawDeg, p.scale)
    }

    trafficSystem?.draw(entX, entZ) { model, x, y, z, yawDeg, pitchDeg, wheel ->
      if (model.hasWheels) model.updateWheelSpin(wheel)
      drawGlb(model, x, y, z, yawDeg, 1f, pitchDeg)
    }
    pedestrianSystem?.draw(entX, entZ) { model, x, y, z, yawDeg, pitchDeg, phase ->
      if (model.hasLimbs) model.updateLimbSwing(phase)
      drawGlb(model, x, y, z, yawDeg, 1f, pitchDeg)
    }

    taxiModel?.let { taxi ->
      if (taxi.hasWheels) taxi.updateWheelSpin(wheelAngle)
      val parkY = if (onFoot) maxOf(RoadNetwork.surfaceHeightAt(carX, carZ), -0.6f) else carY
      val parkPitch = if (onFoot) 0f else carPitchDeg
      drawGlb(taxi, carX, parkY, carZ, Math.toDegrees(carYaw.toDouble()).toFloat(), 1f, parkPitch)
    }
    if (onFoot) {
      playerModel?.let { pm ->
        try {
        if (pm.hasSkin) {
          val clipName = selectPlayerClip(pm)
          val rate = when {
            clipName?.contains("Run", ignoreCase = true) == true ->
              (abs(footSpeedNow) / 3.0f).coerceIn(0.8f, 1.8f)
            clipName?.contains("Walk", ignoreCase = true) == true ->
              (abs(footSpeedNow) / 1.6f).coerceIn(0.7f, 1.8f)
            else -> 1f
          }
          pm.updateAnimation(clipName, lastDt, rate)
        } else if (pm.hasLimbs) {
          pm.updateLimbSwing(if (abs(footSpeedNow) > 0.1f) walkPhase else 0f)
        }
        val bob = if (!pm.hasSkin && abs(footSpeedNow) > 0.1f) abs(sin(walkPhase)) * 0.07f else 0f
        drawGlb(pm, footX, footY + bob + jumpOffset, footZ, Math.toDegrees(footYaw.toDouble()).toFloat(), 1f)
        } catch (e: Exception) {
          android.util.Log.e("BDHexPlayer", "player draw failed", e)
        }
      }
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

  /** Feathered elliptical contact shadow on the ground under an entity. */
  private fun drawBlobShadow(x: Float, y: Float, z: Float, yawDeg: Float, halfW: Float, halfL: Float) {
    if (blobProgram == 0 || blobVertexCount == 0 || bPosLoc < 0) return
    GLES20.glUseProgram(blobProgram)
    GLES20.glEnable(GLES20.GL_BLEND)
    GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
    GLES20.glDepthMask(false)
    Matrix.setIdentityM(modelMat, 0)
    Matrix.translateM(modelMat, 0, x, y, z)
    if (abs(yawDeg) > 0.001f) {
      Matrix.rotateM(modelMat, 0, yawDeg, 0f, 1f, 0f)
    }
    Matrix.scaleM(modelMat, 0, halfW, 1f, halfL)
    Matrix.multiplyMM(mvp, 0, proj, 0, view, 0)
    Matrix.multiplyMM(tmp, 0, mvp, 0, modelMat, 0)
    GLES20.glUniformMatrix4fv(bMvpLoc, 1, false, tmp, 0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, blobVbo)
    GLES20.glEnableVertexAttribArray(bPosLoc)
    GLES20.glVertexAttribPointer(bPosLoc, 3, GLES20.GL_FLOAT, false, 24, 0)
    GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, blobVertexCount)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
    GLES20.glDepthMask(true)
    GLES20.glDisable(GLES20.GL_BLEND)
  }
}

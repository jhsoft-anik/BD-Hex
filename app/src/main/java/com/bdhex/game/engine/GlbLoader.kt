package com.bdhex.game.engine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.opengl.GLES20
import android.opengl.GLUtils
import android.opengl.Matrix
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

/** Textured lit shader used by all GLB models (same design as JO Land's). */
class TexturedShaderProgram {
  val programId: Int
  val aPosLoc: Int
  val aNormalLoc: Int
  val aUvLoc: Int
  val uMvpLoc: Int
  val uModelLoc: Int
  val uLightDirLoc: Int
  val uSunColorLoc: Int
  val uAmbientColorLoc: Int
  val uFogColorLoc: Int
  val uFogDensityLoc: Int
  val uEmissiveLoc: Int
  val uTextureLoc: Int

  init {
    val vs = compileShader(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER)
    val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER)
    programId = GLES20.glCreateProgram()
    GLES20.glAttachShader(programId, vs)
    GLES20.glAttachShader(programId, fs)
    GLES20.glBindAttribLocation(programId, 0, "aPos")
    GLES20.glBindAttribLocation(programId, 1, "aNormal")
    GLES20.glBindAttribLocation(programId, 2, "aUv")
    GLES20.glLinkProgram(programId)
    GLES20.glDeleteShader(vs)
    GLES20.glDeleteShader(fs)
    aPosLoc = GLES20.glGetAttribLocation(programId, "aPos")
    aNormalLoc = GLES20.glGetAttribLocation(programId, "aNormal")
    aUvLoc = GLES20.glGetAttribLocation(programId, "aUv")
    uMvpLoc = GLES20.glGetUniformLocation(programId, "uMvpMatrix")
    uModelLoc = GLES20.glGetUniformLocation(programId, "uModelMatrix")
    uLightDirLoc = GLES20.glGetUniformLocation(programId, "uLightDir")
    uSunColorLoc = GLES20.glGetUniformLocation(programId, "uSunColor")
    uAmbientColorLoc = GLES20.glGetUniformLocation(programId, "uAmbientColor")
    uFogColorLoc = GLES20.glGetUniformLocation(programId, "uFogColor")
    uFogDensityLoc = GLES20.glGetUniformLocation(programId, "uFogDensity")
    uEmissiveLoc = GLES20.glGetUniformLocation(programId, "uEmissive")
    uTextureLoc = GLES20.glGetUniformLocation(programId, "uTexture")
  }

  private fun compileShader(type: Int, code: String): Int {
    val shader = GLES20.glCreateShader(type)
    GLES20.glShaderSource(shader, code)
    GLES20.glCompileShader(shader)
    return shader
  }

  fun dispose() = GLES20.glDeleteProgram(programId)

  companion object {
    private const val VERTEX_SHADER = """
      attribute vec3 aPos;
      attribute vec3 aNormal;
      attribute vec2 aUv;
      uniform mat4 uMvpMatrix;
      uniform mat4 uModelMatrix;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying float vViewDist;
      void main() {
        vec4 worldPos = uModelMatrix * vec4(aPos, 1.0);
        vec4 clipPos = uMvpMatrix * vec4(aPos, 1.0);
        gl_Position = clipPos;
        vNormal = normalize((uModelMatrix * vec4(aNormal, 0.0)).xyz);
        vUv = aUv;
        vViewDist = clipPos.w;
      }
    """
    private const val FRAGMENT_SHADER = """
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      varying vec3 vNormal;
      varying vec2 vUv;
      varying float vViewDist;
      uniform sampler2D uTexture;
      uniform vec3 uLightDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbientColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uEmissive;
      vec3 filmicGrade(vec3 col) {
        vec3 c = max(col, vec3(0.0)) * 1.12;
        vec3 mapped = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
        float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
        vec3 naturalCol = mix(vec3(luma), mapped, 0.80);
        return pow(clamp(naturalCol, 0.0, 1.0), vec3(1.06));
      }
      void main() {
        vec4 tex = texture2D(uTexture, vUv);
        if (tex.a < 0.08) discard;
        vec3 n = normalize(vNormal);
        vec3 lightDir = normalize(uLightDir);
        float diff = max(dot(n, lightDir), 0.0);
        float hemi = 0.5 + 0.5 * n.y;
        vec3 lit = tex.rgb * (uAmbientColor * (0.62 + 0.38 * hemi) + uSunColor * diff * 0.95) +
          tex.rgb * uEmissive;
        float fogDist = max(vViewDist, 0.0) * uFogDensity;
        float fogFactor = clamp(1.0 - exp(-(fogDist * fogDist)), 0.0, 1.0);
        gl_FragColor = vec4(filmicGrade(mix(lit, uFogColor, fogFactor)), 1.0);
      }
    """
  }
}

/**
 * Static GLB model: node transforms baked, normalized to a target height
 * or length, centred on XZ with ground at Y=0. Primitives whose source
 * node name contains "wheel" can be rotated for spin via [updateWheelSpin].
 * Load on the GL thread. Returns null on any failure.
 */
class GlbModel private constructor(
  private val gpuPrimitives: List<GpuPrim>,
  private val glTextureIds: IntArray,
  val sizeX: Float,
  val sizeY: Float,
  val sizeZ: Float,
) {
  val hasWheels: Boolean = gpuPrimitives.any { it.prep.isWheel }
  val hasLimbs: Boolean = gpuPrimitives.any { it.prep.swingKind > 0 }

  fun updateWheelSpin(angleRad: Float) {
    if (!hasWheels) return
    val c = cos(angleRad)
    val s = sin(angleRad)
    for (prim in gpuPrimitives) {
      if (!prim.prep.isWheel) continue
      val base = prim.wheelBasePos ?: continue
      val bn = prim.wheelBaseNorm ?: continue
      val out = prim.wheelFloats ?: continue
      val buf = prim.wheelBuffer ?: continue
      val center = prim.prep.wheelCenter
      for (v in 0 until prim.prep.positions.size / 3) {
        val v3 = v * 3
        val ry = base[v3 + 1] - center[1]
        val rz = base[v3 + 2] - center[2]
        val o6 = v * 6
        out[o6] = base[v3]
        out[o6 + 1] = center[1] + c * ry - s * rz
        out[o6 + 2] = center[2] + s * ry + c * rz
        val ny = bn[v3 + 1]
        val nz = bn[v3 + 2]
        out[o6 + 3] = bn[v3]
        out[o6 + 4] = c * ny - s * nz
        out[o6 + 5] = s * ny + c * nz
      }
      buf.clear()
      buf.put(out)
      buf.position(0)
      GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, prim.posNormVbo)
      GLES20.glBufferSubData(GLES20.GL_ARRAY_BUFFER, 0, out.size * 4, buf)
    }
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  /**
   * Rotates limb prims (node names with leg_l/leg_r/arm_l/arm_r) around
   * their shared hip/shoulder pivot. [phaseRad] is the walk cycle phase:
   * opposite limbs swing in antiphase, arms opposite to same-side legs.
   */
  fun updateLimbSwing(phaseRad: Float) {
    if (!hasLimbs) return
    val s = sin(phaseRad)
    for (prim in gpuPrimitives) {
      val kind = prim.prep.swingKind
      if (kind == 0) continue
      val angle = when (kind) {
        1 -> s * 0.55f
        2 -> -s * 0.55f
        3 -> -s * 0.40f
        else -> s * 0.40f
      }
      val base = prim.wheelBasePos ?: continue
      val bn = prim.wheelBaseNorm ?: continue
      val out = prim.wheelFloats ?: continue
      val buf = prim.wheelBuffer ?: continue
      val center = prim.prep.wheelCenter
      val c = cos(angle)
      val sn = sin(angle)
      for (v in 0 until prim.prep.positions.size / 3) {
        val v3 = v * 3
        val ry = base[v3 + 1] - center[1]
        val rz = base[v3 + 2] - center[2]
        val o6 = v * 6
        out[o6] = base[v3]
        out[o6 + 1] = center[1] + c * ry - sn * rz
        out[o6 + 2] = center[2] + sn * ry + c * rz
        val ny = bn[v3 + 1]
        val nz = bn[v3 + 2]
        out[o6 + 3] = bn[v3]
        out[o6 + 4] = c * ny - sn * nz
        out[o6 + 5] = sn * ny + c * nz
      }
      buf.clear()
      buf.put(out)
      buf.position(0)
      GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, prim.posNormVbo)
      GLES20.glBufferSubData(GLES20.GL_ARRAY_BUFFER, 0, out.size * 4, buf)
    }
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  fun draw(shader: TexturedShaderProgram) {
    if (glTextureIds.isEmpty()) return
    for (prim in gpuPrimitives) {
      val texId = glTextureIds.getOrElse(prim.prep.textureIdx) { glTextureIds[0] }
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
      GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, prim.posNormVbo)
      if (shader.aPosLoc >= 0) {
        GLES20.glEnableVertexAttribArray(shader.aPosLoc)
        GLES20.glVertexAttribPointer(shader.aPosLoc, 3, GLES20.GL_FLOAT, false, 24, 0)
      }
      if (shader.aNormalLoc >= 0) {
        GLES20.glEnableVertexAttribArray(shader.aNormalLoc)
        GLES20.glVertexAttribPointer(shader.aNormalLoc, 3, GLES20.GL_FLOAT, false, 24, 12)
      }
      GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, prim.uvVbo)
      if (shader.aUvLoc >= 0) {
        GLES20.glEnableVertexAttribArray(shader.aUvLoc)
        GLES20.glVertexAttribPointer(shader.aUvLoc, 2, GLES20.GL_FLOAT, false, 8, 0)
      }
      GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, prim.indexVbo)
      GLES20.glDrawElements(GLES20.GL_TRIANGLES, prim.indexCount, prim.indexType, 0)
    }
    GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, 0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  fun dispose() {
    for (p in gpuPrimitives) p.dispose()
    if (glTextureIds.isNotEmpty()) GLES20.glDeleteTextures(glTextureIds.size, glTextureIds, 0)
  }

  private class GpuPrim(
    val posNormVbo: Int,
    val uvVbo: Int,
    val indexVbo: Int,
    val indexCount: Int,
    val indexType: Int,
    val prep: Prep,
    val wheelBasePos: FloatArray? = null,
    val wheelBaseNorm: FloatArray? = null,
    val wheelFloats: FloatArray? = null,
    val wheelBuffer: java.nio.FloatBuffer? = null,
  ) {
    fun dispose() = GLES20.glDeleteBuffers(3, intArrayOf(posNormVbo, uvVbo, indexVbo), 0)
  }

  private class Prep(
    var positions: FloatArray,
    var normals: FloatArray,
    val uvs: FloatArray,
    val indices: IntArray,
    val textureIdx: Int,
    val nodeName: String = "",
    val isWheel: Boolean = false,
    val swingKind: Int = 0,
    var wheelCenter: FloatArray = FloatArray(3),
  ) {
    val isAnimated: Boolean get() = isWheel || swingKind > 0
  }

  private class CpuTex(var bitmap: Bitmap?, val fallbackColorRgb: Int)

  private class Prepared(
    val primitives: List<Prep>,
    val textures: List<CpuTex>,
    val sizeX: Float,
    val sizeY: Float,
    val sizeZ: Float,
  )

  companion object {
    private const val GLB_MAGIC = 0x46546C67
    private const val CHUNK_JSON = 0x4E4F534A
    private const val CHUNK_BIN = 0x004E4942
    private const val TAG = "BDHexGLB"

    fun loadFromAsset(
      context: Context,
      assetPath: String,
      targetLength: Float = 4f,
      targetHeight: Float? = null,
      yawCorrectionDeg: Float = 0f,
    ): GlbModel? {
      return runCatching {
        val bytes = context.assets.open(assetPath).use { it.readBytes() }
        uploadToGpu(parseGlbBytes(bytes, targetLength, targetHeight, yawCorrectionDeg))
      }.onFailure {
        Log.e(TAG, "Failed to load GLB $assetPath", it)
      }.getOrNull()
    }

    private fun uploadToGpu(prepared: Prepared): GlbModel {
      val texIds = IntArray(prepared.textures.size)
      GLES20.glGenTextures(texIds.size, texIds, 0)
      for (i in prepared.textures.indices) {
        val tex = prepared.textures[i]
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texIds[i])
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR_MIPMAP_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_REPEAT)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_REPEAT)
        val bmp = tex.bitmap
        if (bmp != null) {
          GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmp, 0)
          GLES20.glGenerateMipmap(GLES20.GL_TEXTURE_2D)
          bmp.recycle()
          tex.bitmap = null
        } else {
          val fallback = Bitmap.createBitmap(intArrayOf(tex.fallbackColorRgb), 1, 1, Bitmap.Config.ARGB_8888)
          GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, fallback, 0)
          GLES20.glGenerateMipmap(GLES20.GL_TEXTURE_2D)
          fallback.recycle()
        }
      }
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, 0)

      val gpuPrims = prepared.primitives.map { p ->
        val vbos = IntArray(3)
        GLES20.glGenBuffers(3, vbos, 0)
        val vertexCount = p.positions.size / 3
        val posNorm = FloatArray(vertexCount * 6)
        for (v in 0 until vertexCount) {
          val v3 = v * 3
          val o6 = v * 6
          posNorm[o6] = p.positions[v3]
          posNorm[o6 + 1] = p.positions[v3 + 1]
          posNorm[o6 + 2] = p.positions[v3 + 2]
          posNorm[o6 + 3] = p.normals[v3]
          posNorm[o6 + 4] = p.normals[v3 + 1]
          posNorm[o6 + 5] = p.normals[v3 + 2]
        }
        val posNormBuf = ByteBuffer.allocateDirect(posNorm.size * 4)
          .order(ByteOrder.nativeOrder()).asFloatBuffer()
          .apply { put(posNorm); position(0) }
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vbos[0])
        GLES20.glBufferData(
          GLES20.GL_ARRAY_BUFFER, posNorm.size * 4, posNormBuf,
          if (p.isAnimated) GLES20.GL_DYNAMIC_DRAW else GLES20.GL_STATIC_DRAW,
        )
        val wheelFloats = if (p.isAnimated) posNorm.copyOf() else null
        val wheelBuffer = if (p.isAnimated) {
          ByteBuffer.allocateDirect(posNorm.size * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer()
            .apply { put(posNorm); position(0) }
        } else {
          null
        }

        val uvBuf = ByteBuffer.allocateDirect(p.uvs.size * 4)
          .order(ByteOrder.nativeOrder()).asFloatBuffer()
          .apply { put(p.uvs); position(0) }
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vbos[1])
        GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, p.uvs.size * 4, uvBuf, GLES20.GL_STATIC_DRAW)

        val maxIndex = p.indices.maxOrNull() ?: 0
        val indexType: Int
        GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, vbos[2])
        if (maxIndex <= 0xFFFF) {
          indexType = GLES20.GL_UNSIGNED_SHORT
          val shortIndices = ShortArray(p.indices.size) { p.indices[it].toShort() }
          val idxBuf = ByteBuffer.allocateDirect(shortIndices.size * 2)
            .order(ByteOrder.nativeOrder()).asShortBuffer()
            .apply { put(shortIndices); position(0) }
          GLES20.glBufferData(GLES20.GL_ELEMENT_ARRAY_BUFFER, shortIndices.size * 2, idxBuf, GLES20.GL_STATIC_DRAW)
        } else {
          indexType = GLES20.GL_UNSIGNED_INT
          val idxBuf = ByteBuffer.allocateDirect(p.indices.size * 4)
            .order(ByteOrder.nativeOrder()).asIntBuffer()
            .apply { put(p.indices); position(0) }
          GLES20.glBufferData(GLES20.GL_ELEMENT_ARRAY_BUFFER, p.indices.size * 4, idxBuf, GLES20.GL_STATIC_DRAW)
        }
        GpuPrim(
          posNormVbo = vbos[0], uvVbo = vbos[1], indexVbo = vbos[2],
          indexCount = p.indices.size, indexType = indexType, prep = p,
          wheelBasePos = if (p.isAnimated) p.positions.copyOf() else null,
          wheelBaseNorm = if (p.isAnimated) p.normals.copyOf() else null,
          wheelFloats = wheelFloats, wheelBuffer = wheelBuffer,
        )
      }
      GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, 0)
      GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
      return GlbModel(gpuPrims, texIds, prepared.sizeX, prepared.sizeY, prepared.sizeZ)
    }

    private fun parseGlbBytes(
      bytes: ByteArray,
      targetLength: Float,
      targetHeight: Float?,
      yawCorrectionDeg: Float,
    ): Prepared {
      val header = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
      require(header.getInt() == GLB_MAGIC && header.getInt() == 2) { "Unsupported GLB header" }
      val totalLength = header.getInt()

      var jsonString: String? = null
      var binBytes: ByteArray? = null
      var offset = 12
      while (offset + 8 <= minOf(totalLength, bytes.size)) {
        header.position(offset)
        val chunkLen = header.getInt()
        val chunkType = header.getInt()
        val dataStart = offset + 8
        if (chunkType == CHUNK_JSON) {
          jsonString = String(bytes, dataStart, chunkLen, Charsets.UTF_8)
        } else if (chunkType == CHUNK_BIN) {
          binBytes = bytes.copyOfRange(dataStart, dataStart + chunkLen)
        }
        offset = dataStart + chunkLen
      }
      val root = JSONObject(requireNotNull(jsonString) { "Missing JSON chunk" })
      val bin = requireNotNull(binBytes) { "Missing BIN chunk" }
      val binBuf = ByteBuffer.wrap(bin).order(ByteOrder.LITTLE_ENDIAN)

      val bufferViews = root.getJSONArray("bufferViews")
      val accessors = root.getJSONArray("accessors")
      val nodesArr = root.getJSONArray("nodes")
      val nodeCount = nodesArr.length()
      val meshesArr = root.optJSONArray("meshes") ?: JSONArray()

      // Node parents + global matrices.
      val nodeParent = IntArray(nodeCount) { -1 }
      for (i in 0 until nodeCount) {
        nodesArr.getJSONObject(i).optJSONArray("children")?.let { ch ->
          for (c in 0 until ch.length()) nodeParent[ch.getInt(c)] = i
        }
      }
      fun localMatrix(node: JSONObject): FloatArray {
        val mat = FloatArray(16)
        if (node.has("matrix")) {
          val mArr = node.getJSONArray("matrix")
          for (k in 0 until 16) mat[k] = mArr.getDouble(k).toFloat()
          return mat
        }
        Matrix.setIdentityM(mat, 0)
        node.optJSONArray("translation")?.let { t ->
          Matrix.translateM(mat, 0, t.getDouble(0).toFloat(), t.getDouble(1).toFloat(), t.getDouble(2).toFloat())
        }
        node.optJSONArray("rotation")?.let { r ->
          val rotMat = quatToMat4(
            r.getDouble(0).toFloat(), r.getDouble(1).toFloat(),
            r.getDouble(2).toFloat(), r.getDouble(3).toFloat(),
          )
          val tmp = FloatArray(16)
          Matrix.multiplyMM(tmp, 0, mat, 0, rotMat, 0)
          System.arraycopy(tmp, 0, mat, 0, 16)
        }
        node.optJSONArray("scale")?.let { s ->
          Matrix.scaleM(mat, 0, s.getDouble(0).toFloat(), s.getDouble(1).toFloat(), s.getDouble(2).toFloat())
        }
        return mat
      }
      val globalMats = Array(nodeCount) { FloatArray(16) }
      val globalDone = BooleanArray(nodeCount)
      fun computeGlobal(idx: Int, depth: Int) {
        if (globalDone[idx] || depth > 64) return
        val local = localMatrix(nodesArr.getJSONObject(idx))
        val p = nodeParent[idx]
        if (p >= 0) {
          computeGlobal(p, depth + 1)
          Matrix.multiplyMM(globalMats[idx], 0, globalMats[p], 0, local, 0)
        } else {
          System.arraycopy(local, 0, globalMats[idx], 0, 16)
        }
        globalDone[idx] = true
      }
      for (i in 0 until nodeCount) computeGlobal(i, 0)

      // Materials & textures (embedded images or baseColorFactor colours).
      val materialsArr = root.optJSONArray("materials") ?: JSONArray()
      val texturesArr = root.optJSONArray("textures") ?: JSONArray()
      val imagesArr = root.optJSONArray("images") ?: JSONArray()
      val cpuTextures = mutableListOf(CpuTex(null, 0xFFFFFFFF.toInt()))
      val imgIdxToTexIdx = HashMap<Int, Int>()
      val colorToTexIdx = HashMap<Int, Int>()
      fun colorTexture(argb: Int): Int {
        colorToTexIdx[argb]?.let { return it }
        val idx = cpuTextures.size
        cpuTextures.add(CpuTex(null, argb))
        colorToTexIdx[argb] = idx
        return idx
      }
      val matToTexIdx = IntArray(materialsArr.length()) { 0 }
      val matSkip = BooleanArray(materialsArr.length())
      for (mi in 0 until materialsArr.length()) {
        val mat = materialsArr.getJSONObject(mi)
        val pbr = mat.optJSONObject("pbrMetallicRoughness")
        val factor = pbr?.optJSONArray("baseColorFactor")
        val alphaFactor = if (factor != null && factor.length() >= 4) factor.getDouble(3).toFloat() else 1f
        if (alphaFactor < 0.05f) { matSkip[mi] = true; continue }
        val bct = pbr?.optJSONObject("baseColorTexture")
        if (bct != null && texturesArr.length() > 0) {
          val texIdx = bct.getInt("index")
          val imgIdx = texturesArr.getJSONObject(texIdx).optInt("source", -1)
          val existing = imgIdxToTexIdx[imgIdx]
          if (existing != null) {
            matToTexIdx[mi] = existing
          } else {
            val imgObj = if (imgIdx in 0 until imagesArr.length()) imagesArr.getJSONObject(imgIdx) else null
            val uri = imgObj?.optString("uri", "") ?: ""
            val bmp = if (imgObj != null && uri.isEmpty() && imgObj.has("bufferView")) {
              val bv = bufferViews.getJSONObject(imgObj.getInt("bufferView"))
              decodeScaledBitmap(bin, bv.optInt("byteOffset", 0), bv.getInt("byteLength"), maxDim = 1024)
            } else null
            if (bmp != null) {
              val newIdx = cpuTextures.size
              cpuTextures.add(CpuTex(bmp, 0xFFFFFFFF.toInt()))
              imgIdxToTexIdx[imgIdx] = newIdx
              matToTexIdx[mi] = newIdx
            }
          }
        } else if (factor != null && factor.length() >= 3) {
          val r = (factor.getDouble(0).coerceIn(0.0, 1.0) * 255.0).toInt()
          val g = (factor.getDouble(1).coerceIn(0.0, 1.0) * 255.0).toInt()
          val b = (factor.getDouble(2).coerceIn(0.0, 1.0) * 255.0).toInt()
          val a = (alphaFactor.coerceIn(0f, 1f) * 255f).toInt()
          matToTexIdx[mi] = colorTexture((a shl 24) or (r shl 16) or (g shl 8) or b)
        }
      }

      // Bake every scene mesh primitive into model space.
      val preparedPrims = mutableListOf<Prep>()
      var minX = Float.MAX_VALUE; var minY = Float.MAX_VALUE; var minZ = Float.MAX_VALUE
      var maxX = -Float.MAX_VALUE; var maxY = -Float.MAX_VALUE; var maxZ = -Float.MAX_VALUE
      val tmpVec = FloatArray(4)
      val tmpOut = FloatArray(4)

      fun processMesh(meshIdx: Int, globalMat: FloatArray, nodeName: String) {
        if (meshIdx !in 0 until meshesArr.length()) return
        val primsArr = meshesArr.getJSONObject(meshIdx).getJSONArray("primitives")
        for (pi in 0 until primsArr.length()) {
          val prim = primsArr.getJSONObject(pi)
          if (prim.optInt("mode", 4) != 4) continue
          val matIdx = prim.optInt("material", -1)
          if (matIdx in matSkip.indices && matSkip[matIdx]) continue
          val attrs = prim.getJSONObject("attributes")
          val posAcc = accessors.getJSONObject(attrs.getInt("POSITION"))
          val vertCount = posAcc.getInt("count")
          if (vertCount <= 0 || !prim.has("indices")) continue

          val rawPos = readFloatAccessor(posAcc, bufferViews, binBuf, 3)
          var positions = FloatArray(vertCount * 3)
          for (v in 0 until vertCount) {
            val v3 = v * 3
            tmpVec[0] = rawPos[v3]; tmpVec[1] = rawPos[v3 + 1]; tmpVec[2] = rawPos[v3 + 2]; tmpVec[3] = 1f
            Matrix.multiplyMV(tmpOut, 0, globalMat, 0, tmpVec, 0)
            positions[v3] = tmpOut[0]; positions[v3 + 1] = tmpOut[1]; positions[v3 + 2] = tmpOut[2]
            if (tmpOut[0] < minX) minX = tmpOut[0]
            if (tmpOut[0] > maxX) maxX = tmpOut[0]
            if (tmpOut[1] < minY) minY = tmpOut[1]
            if (tmpOut[1] > maxY) maxY = tmpOut[1]
            if (tmpOut[2] < minZ) minZ = tmpOut[2]
            if (tmpOut[2] > maxZ) maxZ = tmpOut[2]
          }
          val uvs = if (attrs.has("TEXCOORD_0")) {
            readFloatAccessor(accessors.getJSONObject(attrs.getInt("TEXCOORD_0")), bufferViews, binBuf, 2)
          } else {
            FloatArray(vertCount * 2)
          }
          var indices = readIndicesAsInt(accessors.getJSONObject(prim.getInt("indices")), bufferViews, binBuf)
          val isWheel = nodeName.contains("wheel", ignoreCase = true)
          val lowerName = nodeName.lowercase()
          val swingKind = when {
            lowerName.contains("leg_l") || lowerName.contains("leg_left") -> 1
            lowerName.contains("leg_r") || lowerName.contains("leg_right") -> 2
            lowerName.contains("arm_l") || lowerName.contains("arm_left") -> 3
            lowerName.contains("arm_r") || lowerName.contains("arm_right") -> 4
            else -> 0
          }
          val textureIdx = if (matIdx in matToTexIdx.indices) matToTexIdx[matIdx] else 0
          if (attrs.has("NORMAL")) {
            val rawNorm = readFloatAccessor(accessors.getJSONObject(attrs.getInt("NORMAL")), bufferViews, binBuf, 3)
            val normals = FloatArray(vertCount * 3)
            for (v in 0 until vertCount) {
              val v3 = v * 3
              tmpVec[0] = rawNorm[v3]; tmpVec[1] = rawNorm[v3 + 1]; tmpVec[2] = rawNorm[v3 + 2]; tmpVec[3] = 0f
              Matrix.multiplyMV(tmpOut, 0, globalMat, 0, tmpVec, 0)
              var nx = tmpOut[0]; var ny = tmpOut[1]; var nz = tmpOut[2]
              val len = sqrt(nx * nx + ny * ny + nz * nz)
              if (len > 1e-6f) { nx /= len; ny /= len; nz /= len } else { nx = 0f; ny = 1f; nz = 0f }
              normals[v3] = nx; normals[v3 + 1] = ny; normals[v3 + 2] = nz
            }
            preparedPrims.add(Prep(positions, normals, uvs, indices, textureIdx, nodeName, isWheel, swingKind))
          } else {
            // Missing normals: expand to flat-shaded triangles.
            val triCount = indices.size / 3
            val expPos = FloatArray(triCount * 9)
            val expNorm = FloatArray(triCount * 9)
            val expUv = FloatArray(triCount * 6)
            for (t in 0 until triCount) {
              val i0 = indices[t * 3]; val i1 = indices[t * 3 + 1]; val i2 = indices[t * 3 + 2]
              if (i0 !in 0 until vertCount || i1 !in 0 until vertCount || i2 !in 0 until vertCount) continue
              val a3 = i0 * 3; val b3 = i1 * 3; val c3 = i2 * 3
              val ux = positions[b3] - positions[a3]; val uy = positions[b3 + 1] - positions[a3 + 1]; val uz = positions[b3 + 2] - positions[a3 + 2]
              val vx = positions[c3] - positions[a3]; val vy = positions[c3 + 1] - positions[a3 + 1]; val vz = positions[c3 + 2] - positions[a3 + 2]
              var nx = uy * vz - uz * vy; var ny = uz * vx - ux * vz; var nz = ux * vy - uy * vx
              val len = sqrt(nx * nx + ny * ny + nz * nz)
              if (len > 1e-9f) { nx /= len; ny /= len; nz /= len } else { nx = 0f; ny = 1f; nz = 0f }
              val corners = intArrayOf(i0, i1, i2)
              for (k in 0..2) {
                val src3 = corners[k] * 3
                val src2 = corners[k] * 2
                val dst9 = (t * 3 + k) * 3
                val dst6 = (t * 3 + k) * 2
                expPos[dst9] = positions[src3]; expPos[dst9 + 1] = positions[src3 + 1]; expPos[dst9 + 2] = positions[src3 + 2]
                expNorm[dst9] = nx; expNorm[dst9 + 1] = ny; expNorm[dst9 + 2] = nz
                expUv[dst6] = uvs[src2]; expUv[dst6 + 1] = uvs[src2 + 1]
              }
            }
            positions = expPos
            indices = IntArray(triCount * 3) { it }
            preparedPrims.add(Prep(positions, expNorm, expUv, indices, textureIdx, nodeName, isWheel))
          }
        }
      }

      val roots = mutableListOf<Int>()
      val scenesArr = root.optJSONArray("scenes")
      if (scenesArr != null && scenesArr.length() > 0) {
        val sceneIdx = root.optInt("scene", 0).coerceIn(0, scenesArr.length() - 1)
        val sceneNodes = scenesArr.getJSONObject(sceneIdx).optJSONArray("nodes")
        if (sceneNodes != null) {
          for (i in 0 until sceneNodes.length()) roots.add(sceneNodes.getInt(i))
        }
      }
      if (roots.isEmpty()) {
        for (i in 0 until nodeCount) if (nodeParent[i] < 0) roots.add(i)
      }
      val visited = BooleanArray(nodeCount)
      fun visit(idx: Int) {
        if (idx !in 0 until nodeCount || visited[idx]) return
        visited[idx] = true
        val node = nodesArr.getJSONObject(idx)
        if (node.has("mesh")) processMesh(node.getInt("mesh"), globalMats[idx], node.optString("name", ""))
        node.optJSONArray("children")?.let { ch ->
          for (c in 0 until ch.length()) visit(ch.getInt(c))
        }
      }
      for (r in roots) visit(r)
      require(preparedPrims.isNotEmpty()) { "No drawable primitives in GLB" }

      // Optional yaw correction onto +Z forward, then bounds-based normalize.
      if (abs(yawCorrectionDeg) > 0.001f) {
        val rad = Math.toRadians(yawCorrectionDeg.toDouble()).toFloat()
        val c = cos(rad); val s = sin(rad)
        fun rotY(arr: FloatArray) {
          var i = 0
          while (i + 2 < arr.size) {
            val x = arr[i]; val z = arr[i + 2]
            arr[i] = c * x + s * z
            arr[i + 2] = -s * x + c * z
            i += 3
          }
        }
        minX = Float.MAX_VALUE; minY = Float.MAX_VALUE; minZ = Float.MAX_VALUE
        maxX = -Float.MAX_VALUE; maxY = -Float.MAX_VALUE; maxZ = -Float.MAX_VALUE
        for (p in preparedPrims) {
          rotY(p.positions)
          rotY(p.normals)
          var i = 0
          while (i + 2 < p.positions.size) {
            val x = p.positions[i]; val y = p.positions[i + 1]; val z = p.positions[i + 2]
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
            if (z < minZ) minZ = z
            if (z > maxZ) maxZ = z
            i += 3
          }
        }
      }

      val sizeX0 = maxX - minX
      val sizeY0 = maxY - minY
      val sizeZ0 = maxZ - minZ
      val lengthAxis = if (sizeZ0 > 0.001f) sizeZ0 else maxOf(sizeX0, sizeY0, 0.001f)
      val scale = if (targetHeight != null) targetHeight / sizeY0.coerceAtLeast(0.001f) else targetLength / lengthAxis
      val centerX = (minX + maxX) * 0.5f
      val centerZ = (minZ + maxZ) * 0.5f
      for (p in preparedPrims) {
        var i = 0
        while (i + 2 < p.positions.size) {
          p.positions[i] = (p.positions[i] - centerX) * scale
          p.positions[i + 1] = (p.positions[i + 1] - minY) * scale
          p.positions[i + 2] = (p.positions[i + 2] - centerZ) * scale
          i += 3
        }
      }
      // Wheel spin centres + limb swing pivots (top of each limb group,
      // shared across prims of the same kind so shoes/hands stay attached).
      val kindTopY = FloatArray(5) { -Float.MAX_VALUE }
      for (p in preparedPrims) {
        if (!p.isAnimated || p.positions.isEmpty()) continue
        var mnX = Float.MAX_VALUE; var mnY = Float.MAX_VALUE; var mnZ = Float.MAX_VALUE
        var mxX = -Float.MAX_VALUE; var mxY = -Float.MAX_VALUE; var mxZ = -Float.MAX_VALUE
        var i = 0
        while (i + 2 < p.positions.size) {
          if (p.positions[i] < mnX) mnX = p.positions[i]
          if (p.positions[i] > mxX) mxX = p.positions[i]
          if (p.positions[i + 1] < mnY) mnY = p.positions[i + 1]
          if (p.positions[i + 1] > mxY) mxY = p.positions[i + 1]
          if (p.positions[i + 2] < mnZ) mnZ = p.positions[i + 2]
          if (p.positions[i + 2] > mxZ) mxZ = p.positions[i + 2]
          i += 3
        }
        p.wheelCenter = floatArrayOf((mnX + mxX) * 0.5f, (mnY + mxY) * 0.5f, (mnZ + mxZ) * 0.5f)
        if (p.swingKind in 1..4 && mxY > kindTopY[p.swingKind]) kindTopY[p.swingKind] = mxY
      }
      for (p in preparedPrims) {
        if (p.swingKind in 1..4) p.wheelCenter[1] = kindTopY[p.swingKind]
      }

      return Prepared(preparedPrims, cpuTextures, sizeX0 * scale, sizeY0 * scale, sizeZ0 * scale)
    }

    private fun decodeScaledBitmap(bytes: ByteArray, offset: Int, length: Int, maxDim: Int): Bitmap? {
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, offset, length, bounds)
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
      var sample = 1
      while ((bounds.outWidth / sample) > maxDim || (bounds.outHeight / sample) > maxDim) sample *= 2
      val opts = BitmapFactory.Options().apply {
        inSampleSize = sample
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }
      return BitmapFactory.decodeByteArray(bytes, offset, length, opts)
    }

    private fun accessorOffsetAndStride(acc: JSONObject, bufferViews: JSONArray, defaultElemBytes: Int): Pair<Int, Int> {
      val bv = bufferViews.getJSONObject(acc.getInt("bufferView"))
      val base = bv.optInt("byteOffset", 0) + acc.optInt("byteOffset", 0)
      val stride = bv.optInt("byteStride", 0).let { if (it > 0) it else defaultElemBytes }
      return base to stride
    }

    private fun readFloatAccessor(acc: JSONObject, bufferViews: JSONArray, buf: ByteBuffer, comps: Int): FloatArray {
      val count = acc.getInt("count")
      val compType = acc.getInt("componentType")
      val normalized = acc.optBoolean("normalized", false)
      val elemBytes = when (compType) {
        5126 -> 4 * comps
        5125 -> 4 * comps
        5123, 5122 -> 2 * comps
        else -> comps
      }
      val (base, stride) = accessorOffsetAndStride(acc, bufferViews, elemBytes)
      val out = FloatArray(count * comps)
      for (i in 0 until count) {
        buf.position(base + i * stride)
        for (c in 0 until comps) {
          out[i * comps + c] = when (compType) {
            5126 -> buf.getFloat()
            5125 -> {
              val v = buf.getInt().toLong() and 0xFFFFFFFFL
              if (normalized) v.toFloat() / 4294967295f else v.toFloat()
            }
            5123 -> {
              val v = buf.getShort().toInt() and 0xFFFF
              if (normalized) v / 65535f else v.toFloat()
            }
            5122 -> {
              val v = buf.getShort().toInt()
              if (normalized) max(v / 32767f, -1f) else v.toFloat()
            }
            5121 -> {
              val v = buf.get().toInt() and 0xFF
              if (normalized) v / 255f else v.toFloat()
            }
            5120 -> {
              val v = buf.get().toInt()
              if (normalized) (v / 127f).coerceIn(-1f, 1f) else v.toFloat()
            }
            else -> 0f
          }
        }
      }
      return out
    }

    private fun readIndicesAsInt(acc: JSONObject, bufferViews: JSONArray, buf: ByteBuffer): IntArray {
      val count = acc.getInt("count")
      val compType = acc.getInt("componentType")
      val elemBytes = when (compType) {
        5125 -> 4
        5123 -> 2
        else -> 1
      }
      val (base, stride) = accessorOffsetAndStride(acc, bufferViews, elemBytes)
      val out = IntArray(count)
      for (i in 0 until count) {
        buf.position(base + i * stride)
        out[i] = when (compType) {
          5125 -> buf.getInt()
          5123 -> buf.getShort().toInt() and 0xFFFF
          else -> buf.get().toInt() and 0xFF
        }
      }
      return out
    }

    private fun quatToMat4(x: Float, y: Float, z: Float, w: Float): FloatArray {
      val xx = x * x; val yy = y * y; val zz = z * z
      val xy = x * y; val xz = x * z; val yz = y * z
      val wx = w * x; val wy = w * y; val wz = w * z
      return floatArrayOf(
        1f - 2f * (yy + zz), 2f * (xy + wz), 2f * (xz - wy), 0f,
        2f * (xy - wz), 1f - 2f * (xx + zz), 2f * (yz + wx), 0f,
        2f * (xz + wy), 2f * (yz - wx), 1f - 2f * (xx + yy), 0f,
        0f, 0f, 0f, 1f,
      )
    }
  }
}

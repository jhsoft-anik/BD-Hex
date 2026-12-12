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
  val aJointLoc: Int
  val aWeightLoc: Int
  val uJointsLoc: Int
  val uUseSkinLoc: Int

  init {
    val vs = compileShader(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER)
    val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER)
    programId = GLES20.glCreateProgram()
    GLES20.glAttachShader(programId, vs)
    GLES20.glAttachShader(programId, fs)
    GLES20.glBindAttribLocation(programId, 0, "aPos")
    GLES20.glBindAttribLocation(programId, 1, "aNormal")
    GLES20.glBindAttribLocation(programId, 2, "aUv")
    GLES20.glBindAttribLocation(programId, 3, "aJoint")
    GLES20.glBindAttribLocation(programId, 4, "aWeight")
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
    aJointLoc = GLES20.glGetAttribLocation(programId, "aJoint")
    aWeightLoc = GLES20.glGetAttribLocation(programId, "aWeight")
    uJointsLoc = GLES20.glGetUniformLocation(programId, "uJoints[0]")
    uUseSkinLoc = GLES20.glGetUniformLocation(programId, "uUseSkin")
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
      attribute vec4 aJoint;
      attribute vec4 aWeight;
      uniform mat4 uMvpMatrix;
      uniform mat4 uModelMatrix;
      uniform mat4 uJoints[64];
      uniform float uUseSkin;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying float vViewDist;
      void main() {
        vec3 pos = aPos;
        vec3 nrm = aNormal;
        if (uUseSkin > 0.5) {
          mat4 sm = uJoints[int(aJoint.x + 0.5)] * aWeight.x
                  + uJoints[int(aJoint.y + 0.5)] * aWeight.y
                  + uJoints[int(aJoint.z + 0.5)] * aWeight.z
                  + uJoints[int(aJoint.w + 0.5)] * aWeight.w;
          pos = (sm * vec4(aPos, 1.0)).xyz;
          nrm = (sm * vec4(aNormal, 0.0)).xyz;
        }
        vec4 worldPos = uModelMatrix * vec4(pos, 1.0);
        vec4 clipPos = uMvpMatrix * vec4(pos, 1.0);
        gl_Position = clipPos;
        vNormal = normalize((uModelMatrix * vec4(nrm, 0.0)).xyz);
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
  private val animClips: List<AnimClip> = emptyList(),
  private val nodeParents: IntArray = IntArray(0),
  private val nodeBaseTrans: FloatArray = FloatArray(0),
  private val nodeBaseQuat: FloatArray = FloatArray(0),
  private val nodeBaseScale: FloatArray = FloatArray(0),
  private val sceneRoots: IntArray = IntArray(0),
) {
  val hasSkin: Boolean = gpuPrimitives.any { it.prep.skinIndex >= 0 }
  val animNames: List<String> get() = animClips.map { it.name }
  private var currentAnimName: String? = null
  private var animTime: Float = 0f
  private val primJointMats: Array<FloatArray?> = Array(gpuPrimitives.size) { null }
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

  /**
   * Advances the skeletal animation by [dt] seconds (scaled by [rate])
   * and recomputes per-primitive joint matrices for GPU skinning.
   * Falls back to an Idle-like clip, then the first clip.
   */
  private var skinDisabled: Boolean = false

  fun updateAnimation(name: String?, dt: Float, rate: Float = 1f) {
    if (!hasSkin || skinDisabled) return
    try {
      updateAnimationInternal(name, dt, rate)
    } catch (e: Exception) {
      android.util.Log.e("BDHexSkin", "updateAnimation failed, falling back to bind pose", e)
      skinDisabled = true
      for (i in primJointMats.indices) primJointMats[i] = null
    }
  }

  private fun updateAnimationInternal(name: String?, dt: Float, rate: Float = 1f) {
    if (!hasSkin) return
    val clip = animClips.firstOrNull { it.name == name }
      ?: animClips.firstOrNull { it.name.contains("Idle", ignoreCase = true) }
      ?: animClips.firstOrNull()
      ?: return
    if (clip.name != currentAnimName) {
      currentAnimName = clip.name
      animTime = 0f
    }
    animTime += dt * rate
    val dur = clip.duration.coerceAtLeast(0.001f)
    val t = animTime % dur
    val n = nodeParents.size
    if (n == 0) return
    val globals = Array(n) { FloatArray(16) }
    val done = BooleanArray(n)
    val local = FloatArray(16)
    fun sampleInto(ch: AnimChannel, out: FloatArray, comps: Int) {
      val times = ch.times
      if (times.isEmpty()) return
      val hi = times.size - 1
      if (t <= times[0]) {
        System.arraycopy(ch.values, 0, out, 0, comps)
        return
      }
      if (t >= times[hi]) {
        System.arraycopy(ch.values, hi * comps, out, 0, comps)
        return
      }
      var lo = 0
      var hi2 = hi
      while (lo + 1 < hi2) {
        val mid = (lo + hi2) / 2
        if (times[mid] <= t) lo = mid else hi2 = mid
      }
      if (ch.step) {
        System.arraycopy(ch.values, lo * comps, out, 0, comps)
        return
      }
      val span = (times[lo + 1] - times[lo]).coerceAtLeast(1e-6f)
      val f = ((t - times[lo]) / span).coerceIn(0f, 1f)
      for (c in 0 until comps) {
        val a = ch.values[lo * comps + c]
        val b = ch.values[(lo + 1) * comps + c]
        out[c] = a + (b - a) * f
      }
    }
    fun computeGlobal(idx: Int, depth: Int) {
      if (done[idx] || depth > 64) return
      var tx = nodeBaseTrans[idx * 3]
      var ty = nodeBaseTrans[idx * 3 + 1]
      var tz = nodeBaseTrans[idx * 3 + 2]
      var qx = nodeBaseQuat[idx * 4]
      var qy = nodeBaseQuat[idx * 4 + 1]
      var qz = nodeBaseQuat[idx * 4 + 2]
      var qw = nodeBaseQuat[idx * 4 + 3]
      var sx = nodeBaseScale[idx * 3]
      var sy = nodeBaseScale[idx * 3 + 1]
      var sz = nodeBaseScale[idx * 3 + 2]
      val tmpV = FloatArray(4)
      clip.byNode[idx]?.forEach { ch ->
        when (ch.path) {
          0 -> {
            sampleInto(ch, tmpV, 3)
            tx = tmpV[0]; ty = tmpV[1]; tz = tmpV[2]
          }
          1 -> {
            sampleInto(ch, tmpV, 4)
            qx = tmpV[0]; qy = tmpV[1]; qz = tmpV[2]; qw = tmpV[3]
          }
          2 -> {
            sampleInto(ch, tmpV, 3)
            sx = tmpV[0]; sy = tmpV[1]; sz = tmpV[2]
          }
        }
      }
      Matrix.setIdentityM(local, 0)
      Matrix.translateM(local, 0, tx, ty, tz)
      val rm = quatToMat4(qx, qy, qz, qw)
      val mul = FloatArray(16)
      Matrix.multiplyMM(mul, 0, local, 0, rm, 0)
      Matrix.scaleM(mul, 0, sx, sy, sz)
      val p = nodeParents[idx]
      if (p >= 0) {
        computeGlobal(p, depth + 1)
        Matrix.multiplyMM(globals[idx], 0, globals[p], 0, mul, 0)
      } else {
        System.arraycopy(mul, 0, globals[idx], 0, 16)
      }
      done[idx] = true
    }
    for (r in sceneRoots) computeGlobal(r, 0)
    for (i in 0 until n) if (!done[i]) computeGlobal(i, 0)
    val tmp1 = FloatArray(16)
    for ((pi, prim) in gpuPrimitives.withIndex()) {
      val prep = prim.prep
      if (prep.skinIndex < 0) continue
      val joints = prep.jointNodes ?: continue
      val invBinds = prep.invBinds ?: continue
      val base = prep.skinBaseMat ?: continue
      val mats = FloatArray(64 * 16)
      for (j in 0 until 64) mats[j * 16 + j] = 1f
      val lim = minOf(joints.size, 64)
      for (j in 0 until lim) {
        Matrix.multiplyMM(tmp1, 0, globals[joints[j]], 0, invBinds, j * 16)
        Matrix.multiplyMM(mats, j * 16, base, 0, tmp1, 0)
      }
      primJointMats[pi] = mats
    }
  }

  fun draw(shader: TexturedShaderProgram) {
    if (glTextureIds.isEmpty()) return
    for ((pi, prim) in gpuPrimitives.withIndex()) {
      val texId = glTextureIds.getOrElse(prim.prep.textureIdx) { glTextureIds[0] }
      val mats = primJointMats.getOrNull(pi)
      val useSkin = prim.prep.skinIndex >= 0 && !skinDisabled && mats != null
      val useBind = prim.prep.skinIndex >= 0 && !useSkin && prim.bindVbo != 0
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
      GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, if (useBind) prim.bindVbo else prim.posNormVbo)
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
      GLES20.glUniform1f(shader.uUseSkinLoc, if (useSkin) 1f else 0f)
      if (useSkin) {
        mats?.let { m -> GLES20.glUniformMatrix4fv(shader.uJointsLoc, 64, false, m, 0) }
        if (shader.aJointLoc >= 0 && prim.jointVbo != 0) {
          GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, prim.jointVbo)
          GLES20.glEnableVertexAttribArray(shader.aJointLoc)
          GLES20.glVertexAttribPointer(shader.aJointLoc, 4, GLES20.GL_FLOAT, false, 16, 0)
        }
        if (shader.aWeightLoc >= 0 && prim.weightVbo != 0) {
          GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, prim.weightVbo)
          GLES20.glEnableVertexAttribArray(shader.aWeightLoc)
          GLES20.glVertexAttribPointer(shader.aWeightLoc, 4, GLES20.GL_FLOAT, false, 16, 0)
        }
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
    val jointVbo: Int = 0,
    val weightVbo: Int = 0,
    val bindVbo: Int = 0,
  ) {
    fun dispose() {
      val all = intArrayOf(posNormVbo, uvVbo, indexVbo, jointVbo, weightVbo, bindVbo)
        .filter { it != 0 }.toIntArray()
      if (all.isNotEmpty()) GLES20.glDeleteBuffers(all.size, all, 0)
    }
  }

  private class AnimChannel(
    val node: Int,
    val path: Int,
    val times: FloatArray,
    val values: FloatArray,
    val step: Boolean,
  )

  private class AnimClip(
    val name: String,
    val channels: List<AnimChannel>,
    val duration: Float,
  ) {
    val byNode: Map<Int, List<AnimChannel>> = channels.groupBy { it.node }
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
    var skinIndex: Int = -1,
    var jointsData: FloatArray? = null,
    var weightsData: FloatArray? = null,
    var invBinds: FloatArray? = null,
    var jointNodes: IntArray? = null,
    var skinBaseMat: FloatArray? = null,
    var meshGlobalMat: FloatArray? = null,
    var bindPositions: FloatArray? = null,
    var bindNormals: FloatArray? = null,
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
    val animClips: List<AnimClip> = emptyList(),
    val nodeParents: IntArray = IntArray(0),
    val nodeBaseTrans: FloatArray = FloatArray(0),
    val nodeBaseQuat: FloatArray = FloatArray(0),
    val nodeBaseScale: FloatArray = FloatArray(0),
    val sceneRoots: IntArray = IntArray(0),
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

        var jointVbo = 0
        var weightVbo = 0
        val skinJoints = p.jointsData
        val skinWeights = p.weightsData
        if (skinJoints != null && skinWeights != null) {
          val jv = IntArray(2)
          GLES20.glGenBuffers(2, jv, 0)
          jointVbo = jv[0]
          weightVbo = jv[1]
          val jb = ByteBuffer.allocateDirect(skinJoints.size * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer()
            .apply { put(skinJoints); position(0) }
          GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, jointVbo)
          GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, skinJoints.size * 4, jb, GLES20.GL_STATIC_DRAW)
          val wb = ByteBuffer.allocateDirect(skinWeights.size * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer()
            .apply { put(skinWeights); position(0) }
          GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, weightVbo)
          GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, skinWeights.size * 4, wb, GLES20.GL_STATIC_DRAW)
        }

        var bindVbo = 0
        val bindPos = p.bindPositions
        val bindNorm = p.bindNormals
        if (bindPos != null && bindNorm != null) {
          val bc = bindPos.size / 3
          val bindInterleaved = FloatArray(bc * 6)
          for (v in 0 until bc) {
            val v3 = v * 3
            val o6 = v * 6
            bindInterleaved[o6] = bindPos[v3]
            bindInterleaved[o6 + 1] = bindPos[v3 + 1]
            bindInterleaved[o6 + 2] = bindPos[v3 + 2]
            bindInterleaved[o6 + 3] = bindNorm[v3]
            bindInterleaved[o6 + 4] = bindNorm[v3 + 1]
            bindInterleaved[o6 + 5] = bindNorm[v3 + 2]
          }
          val bv = IntArray(1)
          GLES20.glGenBuffers(1, bv, 0)
          bindVbo = bv[0]
          val bb = ByteBuffer.allocateDirect(bindInterleaved.size * 4)
            .order(ByteOrder.nativeOrder()).asFloatBuffer()
            .apply { put(bindInterleaved); position(0) }
          GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, bindVbo)
          GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, bindInterleaved.size * 4, bb, GLES20.GL_STATIC_DRAW)
        }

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
          jointVbo = jointVbo, weightVbo = weightVbo, bindVbo = bindVbo,
        )
      }
      GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, 0)
      GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
      return GlbModel(
        gpuPrims, texIds, prepared.sizeX, prepared.sizeY, prepared.sizeZ,
        prepared.animClips, prepared.nodeParents, prepared.nodeBaseTrans,
        prepared.nodeBaseQuat, prepared.nodeBaseScale, prepared.sceneRoots,
      )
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

      fun processMesh(meshIdx: Int, globalMat: FloatArray, nodeName: String, skinIdx: Int = -1) {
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

          var bindPos: FloatArray? = null
          var bindNorm: FloatArray? = null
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
          if (skinIdx >= 0) {
            bindPos = positions.copyOf()
            positions = rawPos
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
          val effSwingKind = if (skinIdx >= 0) 0 else swingKind
          val effIsWheel = isWheel && skinIdx < 0
          var jointsData: FloatArray? = null
          var weightsData: FloatArray? = null
          if (skinIdx >= 0 && attrs.has("JOINTS_0") && attrs.has("WEIGHTS_0")) {
            jointsData = readFloatAccessor(accessors.getJSONObject(attrs.getInt("JOINTS_0")), bufferViews, binBuf, 4)
            weightsData = readFloatAccessor(accessors.getJSONObject(attrs.getInt("WEIGHTS_0")), bufferViews, binBuf, 4)
          }
          var createdPrep: Prep? = null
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
            if (skinIdx >= 0) {
              bindNorm = normals.copyOf()
              System.arraycopy(rawNorm, 0, normals, 0, normals.size)
            }
            val prepN = Prep(positions, normals, uvs, indices, textureIdx, nodeName, effIsWheel, effSwingKind)
            preparedPrims.add(prepN)
            createdPrep = prepN
          } else {
            // Missing normals: expand to flat-shaded triangles.
            val triCount = indices.size / 3
            val expPos = FloatArray(triCount * 9)
            val expNorm = FloatArray(triCount * 9)
            val expUv = FloatArray(triCount * 6)
            val expJoints = if (jointsData != null) FloatArray(triCount * 12) else null
            val expWeights = if (weightsData != null) FloatArray(triCount * 12) else null
            val basePosForExpand = if (skinIdx >= 0) rawPos else positions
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
                val src4 = corners[k] * 4
                val dst12 = (t * 3 + k) * 4
                expPos[dst9] = basePosForExpand[src3]; expPos[dst9 + 1] = basePosForExpand[src3 + 1]; expPos[dst9 + 2] = basePosForExpand[src3 + 2]
                expNorm[dst9] = nx; expNorm[dst9 + 1] = ny; expNorm[dst9 + 2] = nz
                expUv[dst6] = uvs[src2]; expUv[dst6 + 1] = uvs[src2 + 1]
                if (expJoints != null && jointsData != null) {
                  expJoints[dst12] = jointsData!![src4]; expJoints[dst12 + 1] = jointsData!![src4 + 1]
                  expJoints[dst12 + 2] = jointsData!![src4 + 2]; expJoints[dst12 + 3] = jointsData!![src4 + 3]
                }
                if (expWeights != null && weightsData != null) {
                  expWeights[dst12] = weightsData!![src4]; expWeights[dst12 + 1] = weightsData!![src4 + 1]
                  expWeights[dst12 + 2] = weightsData!![src4 + 2]; expWeights[dst12 + 3] = weightsData!![src4 + 3]
                }
              }
            }
            if (expJoints != null) jointsData = expJoints
            if (expWeights != null) weightsData = expWeights
            positions = expPos
            indices = IntArray(triCount * 3) { it }
            val prepF = Prep(positions, expNorm, expUv, indices, textureIdx, nodeName, effIsWheel, effSwingKind)
            preparedPrims.add(prepF)
            createdPrep = prepF
          }
          createdPrep?.let { prep ->
            if (skinIdx >= 0) {
              prep.skinIndex = skinIdx
              prep.jointsData = jointsData
              prep.weightsData = weightsData
              prep.meshGlobalMat = globalMat.copyOf()
              prep.bindPositions = bindPos
              prep.bindNormals = bindNorm
            }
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
        if (node.has("mesh")) processMesh(node.getInt("mesh"), globalMats[idx], node.optString("name", ""), node.optInt("skin", -1))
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
        if (p.skinIndex >= 0) {
          val bp = p.bindPositions
          if (bp != null) {
            var bi = 0
            while (bi + 2 < bp.size) {
              bp[bi] = (bp[bi] - centerX) * scale
              bp[bi + 1] = (bp[bi + 1] - minY) * scale
              bp[bi + 2] = (bp[bi + 2] - centerZ) * scale
              bi += 3
            }
          }
          continue
        }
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

      // Skin bindings: joint nodes + inverse bind matrices per skin.
      val skinsArr = root.optJSONArray("skins")
      if (skinsArr != null) {
        for (p in preparedPrims) {
          if (p.skinIndex < 0) continue
          val skinObj = skinsArr.optJSONObject(p.skinIndex) ?: continue
          val jointsArr = skinObj.optJSONArray("joints")
          if (jointsArr != null) {
            p.jointNodes = IntArray(jointsArr.length()) { jointsArr.getInt(it) }
          }
          if (skinObj.has("inverseBindMatrices")) {
            p.invBinds = readFloatAccessor(
              accessors.getJSONObject(skinObj.getInt("inverseBindMatrices")), bufferViews, binBuf, 16,
            )
          }
        }
      }

      // Skinning base matrices: Norm * meshNodeGlobal.
      run {
        val normMat = FloatArray(16)
        Matrix.setIdentityM(normMat, 0)
        Matrix.scaleM(normMat, 0, scale, scale, scale)
        Matrix.translateM(normMat, 0, -centerX, -minY, -centerZ)
        for (p in preparedPrims) {
          if (p.skinIndex < 0) continue
          val mg = p.meshGlobalMat ?: continue
          val base = FloatArray(16)
          Matrix.multiplyMM(base, 0, normMat, 0, mg, 0)
          p.skinBaseMat = base
        }
      }

      // Node base TRS (for animation evaluation).
      val baseTrans = FloatArray(nodeCount * 3)
      val baseQuat = FloatArray(nodeCount * 4)
      val baseScale = FloatArray(nodeCount * 3)
      for (ni in 0 until nodeCount) {
        baseQuat[ni * 4 + 3] = 1f
        baseScale[ni * 3] = 1f
        baseScale[ni * 3 + 1] = 1f
        baseScale[ni * 3 + 2] = 1f
        val nodeObj = nodesArr.getJSONObject(ni)
        if (nodeObj.has("matrix")) {
          val mArr = nodeObj.getJSONArray("matrix")
          val m = FloatArray(16) { mArr.getDouble(it).toFloat() }
          baseTrans[ni * 3] = m[12]
          baseTrans[ni * 3 + 1] = m[13]
          baseTrans[ni * 3 + 2] = m[14]
          val sx = sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2])
          val sy = sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6])
          val sz = sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10])
          baseScale[ni * 3] = sx
          baseScale[ni * 3 + 1] = sy
          baseScale[ni * 3 + 2] = sz
          val r00 = if (sx > 1e-9f) m[0] / sx else 1f
          val r10 = if (sx > 1e-9f) m[1] / sx else 0f
          val r20 = if (sx > 1e-9f) m[2] / sx else 0f
          val r01 = if (sy > 1e-9f) m[4] / sy else 0f
          val r11 = if (sy > 1e-9f) m[5] / sy else 1f
          val r21 = if (sy > 1e-9f) m[6] / sy else 0f
          val r02 = if (sz > 1e-9f) m[8] / sz else 0f
          val r12 = if (sz > 1e-9f) m[9] / sz else 0f
          val r22 = if (sz > 1e-9f) m[10] / sz else 1f
          val trace = r00 + r11 + r22
          var qx = 0f
          var qy = 0f
          var qz = 0f
          var qw = 1f
          if (trace > 0f) {
            val s = sqrt(trace + 1f) * 2f
            qw = 0.25f * s
            qx = (r21 - r12) / s
            qy = (r02 - r20) / s
            qz = (r10 - r01) / s
          } else if (r00 > r11 && r00 > r22) {
            val s = sqrt(1f + r00 - r11 - r22) * 2f
            qw = (r21 - r12) / s
            qx = 0.25f * s
            qy = (r01 + r10) / s
            qz = (r02 + r20) / s
          } else if (r11 > r22) {
            val s = sqrt(1f + r11 - r00 - r22) * 2f
            qw = (r02 - r20) / s
            qx = (r01 + r10) / s
            qy = 0.25f * s
            qz = (r12 + r21) / s
          } else {
            val s = sqrt(1f + r22 - r00 - r11) * 2f
            qw = (r10 - r01) / s
            qx = (r02 + r20) / s
            qy = (r12 + r21) / s
            qz = 0.25f * s
          }
          baseQuat[ni * 4] = qx
          baseQuat[ni * 4 + 1] = qy
          baseQuat[ni * 4 + 2] = qz
          baseQuat[ni * 4 + 3] = qw
        } else {
          nodeObj.optJSONArray("translation")?.let { t ->
            baseTrans[ni * 3] = t.getDouble(0).toFloat()
            baseTrans[ni * 3 + 1] = t.getDouble(1).toFloat()
            baseTrans[ni * 3 + 2] = t.getDouble(2).toFloat()
          }
          nodeObj.optJSONArray("rotation")?.let { r ->
            baseQuat[ni * 4] = r.getDouble(0).toFloat()
            baseQuat[ni * 4 + 1] = r.getDouble(1).toFloat()
            baseQuat[ni * 4 + 2] = r.getDouble(2).toFloat()
            baseQuat[ni * 4 + 3] = r.getDouble(3).toFloat()
          }
          nodeObj.optJSONArray("scale")?.let { s ->
            baseScale[ni * 3] = s.getDouble(0).toFloat()
            baseScale[ni * 3 + 1] = s.getDouble(1).toFloat()
            baseScale[ni * 3 + 2] = s.getDouble(2).toFloat()
          }
        }
      }

      // Animation clips (LINEAR/STEP; CUBICSPLINE approximated by value keys).
      val clips = mutableListOf<AnimClip>()
      val animsArr = root.optJSONArray("animations")
      if (animsArr != null) {
        for (ai in 0 until animsArr.length()) {
          val animObj = animsArr.getJSONObject(ai)
          val samplersArr = animObj.getJSONArray("samplers")
          val channelsArr = animObj.getJSONArray("channels")
          val sampTimes = mutableListOf<FloatArray>()
          val sampValues = mutableListOf<FloatArray>()
          val sampStep = mutableListOf<Boolean>()
          var duration = 0f
          for (si in 0 until samplersArr.length()) {
            val samp = samplersArr.getJSONObject(si)
            val inAcc = accessors.getJSONObject(samp.getInt("input"))
            val outAcc = accessors.getJSONObject(samp.getInt("output"))
            val times = readFloatAccessor(inAcc, bufferViews, binBuf, 1)
            if (times.isNotEmpty()) duration = maxOf(duration, times[times.size - 1])
            val comps = when (outAcc.optString("type")) {
              "SCALAR" -> 1
              "VEC2" -> 2
              "VEC4" -> 4
              else -> 3
            }
            val interp = samp.optString("interpolation", "LINEAR")
            val rawVals = readFloatAccessor(
              outAcc, bufferViews, binBuf,
              if (interp == "CUBICSPLINE") comps * 3 else comps,
            )
            val values = if (interp == "CUBICSPLINE") {
              val cnt = times.size
              FloatArray(cnt * comps) { idx ->
                val key = idx / comps
                val c = idx % comps
                rawVals[key * comps * 3 + comps + c]
              }
            } else {
              rawVals
            }
            sampTimes.add(times)
            sampValues.add(values)
            sampStep.add(interp == "STEP")
          }
          val channels = mutableListOf<AnimChannel>()
          for (ci in 0 until channelsArr.length()) {
            val chObj = channelsArr.getJSONObject(ci)
            val target = chObj.getJSONObject("target")
            val path = when (target.optString("path")) {
              "translation" -> 0
              "rotation" -> 1
              "scale" -> 2
              else -> -1
            }
            if (path < 0 || !target.has("node")) continue
            val sIdx = chObj.getInt("sampler")
            if (sIdx !in sampTimes.indices) continue
            channels.add(AnimChannel(target.getInt("node"), path, sampTimes[sIdx], sampValues[sIdx], sampStep[sIdx]))
          }
          clips.add(AnimClip(animObj.optString("name", "clip$ai"), channels, duration))
        }
      }

      return Prepared(
        preparedPrims, cpuTextures, sizeX0 * scale, sizeY0 * scale, sizeZ0 * scale,
        clips, nodeParent, baseTrans, baseQuat, baseScale, roots.toIntArray(),
      )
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

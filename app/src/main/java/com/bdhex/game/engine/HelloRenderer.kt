package com.bdhex.game.engine

import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.cos
import kotlin.math.sin

/**
 * P0 skeleton scene: sky clear colour, ground, a road strip and a few
 * towers at real scale (human figure 1.75m for reference). The camera
 * slowly orbits the centre so the scene is alive on launch.
 */
class HelloRenderer : GLSurfaceView.Renderer {
  private var program = 0
  private var aPosLoc = -1
  private var aColorLoc = -1
  private var uMvpLoc = -1
  private var vbo = 0
  private var vertexCount = 0

  private val proj = FloatArray(16)
  private val view = FloatArray(16)
  private val mvp = FloatArray(16)
  private var startNs = 0L

  private data class Vert(val x: Float, val y: Float, val z: Float, val r: Float, val g: Float, val b: Float)

  private fun buildScene(): FloatArray {
    val verts = mutableListOf<Vert>()
    fun quad(
      ax: Float, ay: Float, az: Float,
      bx: Float, by: Float, bz: Float,
      cx: Float, cy: Float, cz: Float,
      dx: Float, dy: Float, dz: Float,
      shade: Float, r: Float, g: Float, b: Float,
    ) {
      val cr = r * shade; val cg = g * shade; val cb = b * shade
      verts += Vert(ax, ay, az, cr, cg, cb)
      verts += Vert(bx, by, bz, cr, cg, cb)
      verts += Vert(cx, cy, cz, cr, cg, cb)
      verts += Vert(ax, ay, az, cr, cg, cb)
      verts += Vert(cx, cy, cz, cr, cg, cb)
      verts += Vert(dx, dy, dz, cr, cg, cb)
    }
    fun box(cx: Float, cy: Float, cz: Float, sx: Float, sy: Float, sz: Float, r: Float, g: Float, b: Float) {
      val x0 = cx - sx / 2; val x1 = cx + sx / 2
      val y0 = cy - sy / 2; val y1 = cy + sy / 2
      val z0 = cz - sz / 2; val z1 = cz + sz / 2
      quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 1.0f, r, g, b) // top
      quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0.45f, r, g, b) // bottom
      quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0.85f, r, g, b) // front (+Z)
      quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0.65f, r, g, b) // back
      quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 0.75f, r, g, b) // right
      quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, 0.55f, r, g, b) // left
    }

    // Ground and road strip running north-south (toward -Z).
    box(0f, -0.25f, 0f, 160f, 0.5f, 160f, 0.32f, 0.52f, 0.28f)
    box(0f, 0.03f, 0f, 7f, 0.06f, 160f, 0.20f, 0.21f, 0.24f)
    // Towers of different heights (metres) as scale references.
    box(-14f, 17f, -12f, 11f, 34f, 11f, 0.55f, 0.62f, 0.72f) // ~10 floors
    box(13f, 25f, -8f, 12f, 50f, 12f, 0.62f, 0.68f, 0.78f) // ~15 floors
    box(-16f, 7f, 10f, 9f, 14f, 9f, 0.78f, 0.70f, 0.58f)
    box(15f, 4f, 12f, 10f, 8f, 10f, 0.72f, 0.62f, 0.55f)
    // Human figure (1.75m) standing on the roadside for scale.
    box(4.5f, 0.875f, 3f, 0.45f, 1.75f, 0.3f, 0.95f, 0.45f, 0.15f)

    val out = FloatArray(verts.size * 6)
    verts.forEachIndexed { i, v ->
      val o = i * 6
      out[o] = v.x; out[o + 1] = v.y; out[o + 2] = v.z
      out[o + 3] = v.r; out[o + 4] = v.g; out[o + 5] = v.b
    }
    return out
  }

  override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
    GLES20.glEnable(GLES20.GL_DEPTH_TEST)
    GLES20.glDisable(GLES20.GL_CULL_FACE)
    val vs = compileShader(GLES20.GL_VERTEX_SHADER, VERT_SRC)
    val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, FRAG_SRC)
    program = GLES20.glCreateProgram()
    GLES20.glAttachShader(program, vs)
    GLES20.glAttachShader(program, fs)
    GLES20.glBindAttribLocation(program, 0, "aPos")
    GLES20.glBindAttribLocation(program, 1, "aColor")
    GLES20.glLinkProgram(program)
    GLES20.glDeleteShader(vs)
    GLES20.glDeleteShader(fs)
    aPosLoc = GLES20.glGetAttribLocation(program, "aPos")
    aColorLoc = GLES20.glGetAttribLocation(program, "aColor")
    uMvpLoc = GLES20.glGetUniformLocation(program, "uMvpMatrix")

    val data = buildScene()
    vertexCount = data.size / 6
    val vbos = IntArray(1)
    GLES20.glGenBuffers(1, vbos, 0)
    vbo = vbos[0]
    val buf: FloatBuffer = ByteBuffer.allocateDirect(data.size * 4)
      .order(ByteOrder.nativeOrder()).asFloatBuffer()
    buf.put(data).position(0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vbo)
    GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, data.size * 4, buf, GLES20.GL_STATIC_DRAW)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
    startNs = System.nanoTime()
  }

  override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
    GLES20.glViewport(0, 0, width, height)
    val aspect = width.toFloat() / maxOf(1, height).toFloat()
    Matrix.perspectiveM(proj, 0, 60f, aspect, 0.1f, 600f)
  }

  override fun onDrawFrame(gl: GL10?) {
    GLES20.glClearColor(0.36f, 0.62f, 0.78f, 1f)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

    val t = (System.nanoTime() - startNs) / 1_000_000_000f
    val ang = t * 0.06f
    val camX = sin(ang) * 34f
    val camZ = cos(ang) * 34f
    Matrix.setLookAtM(view, 0, camX, 20f, camZ, 0f, 6f, 0f, 0f, 1f, 0f)
    Matrix.multiplyMM(mvp, 0, proj, 0, view, 0)

    GLES20.glUseProgram(program)
    GLES20.glUniformMatrix4fv(uMvpLoc, 1, false, mvp, 0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vbo)
    if (aPosLoc >= 0) {
      GLES20.glEnableVertexAttribArray(aPosLoc)
      GLES20.glVertexAttribPointer(aPosLoc, 3, GLES20.GL_FLOAT, false, 24, 0)
    }
    if (aColorLoc >= 0) {
      GLES20.glEnableVertexAttribArray(aColorLoc)
      GLES20.glVertexAttribPointer(aColorLoc, 3, GLES20.GL_FLOAT, false, 24, 12)
    }
    GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, vertexCount)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
  }

  private fun compileShader(type: Int, code: String): Int {
    val shader = GLES20.glCreateShader(type)
    GLES20.glShaderSource(shader, code)
    GLES20.glCompileShader(shader)
    return shader
  }

  companion object {
    private const val VERT_SRC = """
      attribute vec3 aPos;
      attribute vec3 aColor;
      uniform mat4 uMvpMatrix;
      varying vec3 vColor;
      void main() {
        gl_Position = uMvpMatrix * vec4(aPos, 1.0);
        vColor = aColor;
      }
    """
    private const val FRAG_SRC = """
      precision mediump float;
      varying vec3 vColor;
      void main() { gl_FragColor = vec4(vColor, 1.0); }
    """
  }
}

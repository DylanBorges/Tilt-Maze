package expo.modules.tiltgamepad

import android.content.Context
import android.hardware.input.InputManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Window
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToInt

private const val DEADZONE = 0.12f
private const val MIN_EMIT_INTERVAL_MS = 16L

/**
 * Lê controles físicos (USB-C / Bluetooth) direto do Android.
 *
 * O WebView escondido que o app usava antes entregava os botões, mas não o analógico.
 * Aqui os eventos do controle são capturados na janela da Activity (a forma oficial do Android)
 * e repassados ao JavaScript como `onAxes`, `onButton` e `onStatus`.
 */
class TiltGamepadModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())

  private var active = false
  private var capture = false
  private var installedOn: Window? = null
  private var deviceListener: InputManager.InputDeviceListener? = null

  // Última leitura de cada fonte de direção
  private var stickX = 0f
  private var stickY = 0f
  private var hatX = 0f
  private var hatY = 0f
  private var dpadLeft = false
  private var dpadRight = false
  private var dpadUp = false
  private var dpadDown = false

  private var sentX = 0f
  private var sentY = 0f
  private var lastEmitAt = 0L

  override fun definition() = ModuleDefinition {
    Name("TiltGamepad")

    Events("onAxes", "onButton", "onStatus")

    // capture = true: o app consome os eventos do controle (o analógico não navega pelos menus do Android).
    Function("start") { captureEvents: Boolean ->
      mainHandler.post { startListening(captureEvents) }
      return@Function
    }

    Function("stop") {
      mainHandler.post { stopListening() }
      null
    }

    Function("getStatus") {
      return@Function statusBundle()
    }

    OnDestroy {
      mainHandler.post { stopListening() }
    }
  }

  // ---- ciclo de vida ----

  private fun startListening(captureEvents: Boolean) {
    capture = captureEvents
    installCallback()
    active = true
    registerDeviceListener()
    emitStatus()
  }

  private fun stopListening() {
    active = false
    unregisterDeviceListener()
    resetDirections()
    publishAxes(true)
  }

  /** Coloca nosso filtro na janela da Activity atual. Só é instalado uma vez por janela. */
  private fun installCallback() {
    val window = appContext.currentActivity?.window ?: return
    if (window === installedOn) return
    val current = window.callback
    if (current is GamepadWindowCallback) {
      installedOn = window
      return
    }
    if (current == null) return
    window.callback = GamepadWindowCallback(current)
    installedOn = window
  }

  private fun inputManager(): InputManager? {
    val context = appContext.reactContext ?: return null
    return context.getSystemService(Context.INPUT_SERVICE) as? InputManager
  }

  private fun registerDeviceListener() {
    if (deviceListener != null) return
    val manager = inputManager() ?: return
    val listener = object : InputManager.InputDeviceListener {
      override fun onInputDeviceAdded(deviceId: Int) = emitStatus()
      override fun onInputDeviceRemoved(deviceId: Int) {
        resetDirections()
        publishAxes(true)
        emitStatus()
      }
      override fun onInputDeviceChanged(deviceId: Int) = emitStatus()
    }
    manager.registerInputDeviceListener(listener, mainHandler)
    deviceListener = listener
  }

  private fun unregisterDeviceListener() {
    val listener = deviceListener ?: return
    inputManager()?.unregisterInputDeviceListener(listener)
    deviceListener = null
  }

  // ---- status do controle ----

  private fun gamepads(): List<InputDevice> {
    val result = ArrayList<InputDevice>()
    for (id in InputDevice.getDeviceIds()) {
      val device = InputDevice.getDevice(id) ?: continue
      if (device.isVirtual) continue
      val sources = device.sources
      val isGamepad = (sources and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
      val isJoystick = (sources and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK
      if (isGamepad || isJoystick) result.add(device)
    }
    return result
  }

  private fun statusBundle(): Bundle {
    val first = gamepads().firstOrNull()
    val body = Bundle()
    body.putBoolean("connected", first != null)
    body.putString("name", first?.name ?: "")
    return body
  }

  private fun emitStatus() {
    sendEvent("onStatus", statusBundle())
  }

  // ---- direção ----

  private fun resetDirections() {
    stickX = 0f
    stickY = 0f
    hatX = 0f
    hatY = 0f
    dpadLeft = false
    dpadRight = false
    dpadUp = false
    dpadDown = false
  }

  private fun deadzone(value: Float): Float = if (abs(value) < DEADZONE) 0f else value

  private fun handleMotion(event: MotionEvent) {
    stickX = deadzone(event.getAxisValue(MotionEvent.AXIS_X))
    stickY = deadzone(event.getAxisValue(MotionEvent.AXIS_Y))
    hatX = event.getAxisValue(MotionEvent.AXIS_HAT_X)
    hatY = event.getAxisValue(MotionEvent.AXIS_HAT_Y)
    publishAxes(false)
  }

  /** Junta analógico, direcional por eixo e direcional por tecla, nessa ordem de prioridade. */
  private fun publishAxes(force: Boolean) {
    var x = stickX
    var y = stickY
    if (x == 0f && y == 0f) {
      x = hatX
      y = hatY
    }
    if (x == 0f && y == 0f) {
      x = (if (dpadRight) 1f else 0f) - (if (dpadLeft) 1f else 0f)
      y = (if (dpadDown) 1f else 0f) - (if (dpadUp) 1f else 0f)
    }
    // O círculo do analógico pode passar de 1 nas diagonais
    val length = hypot(x, y)
    if (length > 1f) {
      x /= length
      y /= length
    }
    x = (x * 100f).roundToInt() / 100f
    y = (y * 100f).roundToInt() / 100f
    if (x == sentX && y == sentY) return

    val now = SystemClock.uptimeMillis()
    val toZero = x == 0f && y == 0f
    if (!force && !toZero && now - lastEmitAt < MIN_EMIT_INTERVAL_MS) return

    sentX = x
    sentY = y
    lastEmitAt = now
    val body = Bundle()
    body.putDouble("x", x.toDouble())
    body.putDouble("y", y.toDouble())
    sendEvent("onAxes", body)
  }

  // ---- botões ----

  private fun buttonName(keyCode: Int): String? = when (keyCode) {
    KeyEvent.KEYCODE_BUTTON_A -> "a"
    KeyEvent.KEYCODE_BUTTON_B -> "b"
    KeyEvent.KEYCODE_BUTTON_X -> "x"
    KeyEvent.KEYCODE_BUTTON_Y -> "y"
    KeyEvent.KEYCODE_BUTTON_L1 -> "lb"
    KeyEvent.KEYCODE_BUTTON_R1 -> "rb"
    KeyEvent.KEYCODE_BUTTON_L2 -> "lt"
    KeyEvent.KEYCODE_BUTTON_R2 -> "rt"
    KeyEvent.KEYCODE_BUTTON_SELECT -> "back"
    KeyEvent.KEYCODE_BUTTON_START -> "start"
    KeyEvent.KEYCODE_BUTTON_THUMBL -> "ls"
    KeyEvent.KEYCODE_BUTTON_THUMBR -> "rs"
    KeyEvent.KEYCODE_DPAD_UP -> "up"
    KeyEvent.KEYCODE_DPAD_DOWN -> "down"
    KeyEvent.KEYCODE_DPAD_LEFT -> "left"
    KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
    KeyEvent.KEYCODE_BUTTON_MODE -> "home"
    else -> null
  }

  private fun isFromGamepad(event: KeyEvent): Boolean {
    val source = event.source
    return (source and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD ||
      (source and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK ||
      (source and InputDevice.SOURCE_DPAD) == InputDevice.SOURCE_DPAD
  }

  /** Retorna verdadeiro se a tecla é um botão de controle que o módulo trata. */
  private fun handleKey(event: KeyEvent): Boolean {
    val name = buttonName(event.keyCode) ?: return false
    val pressed = event.action == KeyEvent.ACTION_DOWN
    if (event.action != KeyEvent.ACTION_DOWN && event.action != KeyEvent.ACTION_UP) return true
    // Repetição automática de tecla não é um novo toque
    if (pressed && event.repeatCount > 0) return true

    when (event.keyCode) {
      KeyEvent.KEYCODE_DPAD_LEFT -> dpadLeft = pressed
      KeyEvent.KEYCODE_DPAD_RIGHT -> dpadRight = pressed
      KeyEvent.KEYCODE_DPAD_UP -> dpadUp = pressed
      KeyEvent.KEYCODE_DPAD_DOWN -> dpadDown = pressed
    }

    val body = Bundle()
    body.putString("name", name)
    body.putBoolean("pressed", pressed)
    sendEvent("onButton", body)

    when (event.keyCode) {
      KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT,
      KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN -> publishAxes(false)
    }
    return true
  }

  /**
   * Filtro na janela da Activity: vê os eventos de controle antes de qualquer tela.
   * Fora de uso (`active = false`) ele repassa tudo sem mexer.
   */
  private inner class GamepadWindowCallback(private val delegate: Window.Callback) :
    Window.Callback by delegate {

    override fun dispatchGenericMotionEvent(event: MotionEvent?): Boolean {
      if (active && event != null &&
        (event.source and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK &&
        event.actionMasked == MotionEvent.ACTION_MOVE
      ) {
        handleMotion(event)
        if (capture) return true
      }
      return delegate.dispatchGenericMotionEvent(event)
    }

    override fun dispatchKeyEvent(event: KeyEvent?): Boolean {
      if (active && event != null && isFromGamepad(event)) {
        if (handleKey(event) && capture) return true
      }
      return delegate.dispatchKeyEvent(event)
    }
  }
}

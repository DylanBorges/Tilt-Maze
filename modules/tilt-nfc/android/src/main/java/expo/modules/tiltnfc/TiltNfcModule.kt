package expo.modules.tiltnfc

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.cardemulation.CardEmulation
import android.nfc.tech.IsoDep
import android.os.Bundle
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TiltNfcModule : Module() {
  private var reading = false
  private var emulating = false

  private val activity: Activity?
    get() = appContext.currentActivity

  private fun adapter(): NfcAdapter? {
    val context = appContext.reactContext ?: return null
    return NfcAdapter.getDefaultAdapter(context)
  }

  override fun definition() = ModuleDefinition {
    Name("TiltNfc")

    Events("onTag", "onError")

    // "unsupported" (sem NFC), "disabled" (NFC desligado) ou "ready"
    Function("getState") {
      val nfc = adapter()
      when {
        nfc == null -> "unsupported"
        !nfc.isEnabled -> "disabled"
        else -> "ready"
      }
    }

    Function("openSettings") {
      val context = appContext.reactContext
      if (context != null) {
        val intent = Intent(Settings.ACTION_NFC_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
      }
      null
    }

    /** Passa a emitir `text` como etiqueta NDEF para outro celular ler. */
    Function("startEmulating") { text: String ->
      val current = activity
      val nfc = adapter()
      if (current == null || nfc == null) return@Function false
      NdefTag.content = NdefTag.encodeText(text)
      NdefTag.reset()
      try {
        val emulation = CardEmulation.getInstance(nfc)
        emulation.setPreferredService(current, ComponentName(current, TiltNfcService::class.java))
      } catch (_: Exception) {
        // Sem preferência definida, o Android ainda responde pelo serviço registrado
      }
      emulating = true
      true
    }

    Function("stopEmulating") {
      stopEmulatingInternal()
      null
    }

    /** Fica esperando encostar em outra etiqueta e avisa com `onTag` quando ler o texto. */
    Function("startReading") {
      val current = activity
      val nfc = adapter()
      if (current == null || nfc == null) return@Function false
      nfc.enableReaderMode(
        current,
        { tag -> readTag(tag) },
        NfcAdapter.FLAG_READER_NFC_A or
          NfcAdapter.FLAG_READER_NFC_B or
          NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK or
          NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS,
        null
      )
      reading = true
      true
    }

    Function("stopReading") {
      stopReadingInternal()
      null
    }

    OnDestroy {
      stopEmulatingInternal()
      stopReadingInternal()
    }
  }

  private fun stopEmulatingInternal() {
    if (!emulating) return
    emulating = false
    NdefTag.content = null
    NdefTag.reset()
    val current = activity
    val nfc = adapter()
    if (current != null && nfc != null) {
      try {
        CardEmulation.getInstance(nfc).unsetPreferredService(current)
      } catch (_: Exception) {
      }
    }
  }

  private fun stopReadingInternal() {
    if (!reading) return
    reading = false
    val current = activity
    val nfc = adapter()
    if (current != null && nfc != null) {
      try {
        nfc.disableReaderMode(current)
      } catch (_: Exception) {
      }
    }
  }

  private fun readTag(tag: Tag) {
    val iso = IsoDep.get(tag) ?: return
    try {
      iso.connect()
      iso.timeout = 3000
      val select = byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, NdefTag.AID.size.toByte()) +
        NdefTag.AID + byteArrayOf(0x00)
      if (!isOk(iso.transceive(select))) return fail("Esse aparelho não respondeu como uma sala.")
      val selectNdef = byteArrayOf(0x00, 0xA4.toByte(), 0x00, 0x0C, 0x02, 0xE1.toByte(), 0x04)
      if (!isOk(iso.transceive(selectNdef))) return fail("Não consegui ler a sala. Tente encostar de novo.")
      val head = iso.transceive(byteArrayOf(0x00, 0xB0.toByte(), 0x00, 0x00, 0x02))
      if (!isOk(head) || head.size < 4) return fail("Não consegui ler a sala. Tente encostar de novo.")
      val length = ((head[0].toInt() and 0xFF) shl 8) or (head[1].toInt() and 0xFF)
      val message = ArrayList<Byte>()
      var offset = 2
      while (message.size < length) {
        val chunk = minOf(0x3B, length - message.size)
        val response = iso.transceive(
          byteArrayOf(0x00, 0xB0.toByte(), (offset shr 8).toByte(), offset.toByte(), chunk.toByte())
        )
        if (!isOk(response) || response.size <= 2) return fail("Não consegui ler a sala. Tente encostar de novo.")
        for (i in 0 until response.size - 2) message.add(response[i])
        offset += response.size - 2
      }
      val text = NdefTag.decodeText(message.toByteArray())
      if (text == null) fail("Esse aparelho não respondeu como uma sala.")
      else sendEvent("onTag", Bundle().apply { putString("text", text) })
    } catch (_: Exception) {
      fail("A conexão NFC foi interrompida. Tente encostar de novo.")
    } finally {
      try {
        iso.close()
      } catch (_: Exception) {
      }
    }
  }

  private fun isOk(response: ByteArray): Boolean =
    response.size >= 2 &&
      response[response.size - 2] == 0x90.toByte() &&
      response[response.size - 1] == 0x00.toByte()

  private fun fail(message: String) {
    sendEvent("onError", Bundle().apply { putString("message", message) })
  }
}

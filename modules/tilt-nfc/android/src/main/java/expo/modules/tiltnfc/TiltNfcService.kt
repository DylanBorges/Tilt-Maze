package expo.modules.tiltnfc

import android.nfc.cardemulation.HostApduService
import android.os.Bundle

/** Responde ao leitor NFC com a etiqueta emulada (ver [NdefTag]). */
class TiltNfcService : HostApduService() {
  override fun processCommandApdu(commandApdu: ByteArray?, extras: Bundle?): ByteArray {
    if (commandApdu == null) return byteArrayOf(0x6F, 0x00)
    return NdefTag.respond(commandApdu)
  }

  override fun onDeactivated(reason: Int) {
    NdefTag.reset()
  }
}

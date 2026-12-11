package expo.modules.tiltnfc

/**
 * Etiqueta NDEF "Type 4" mínima, com um único registro de texto.
 * Comandos APDU usados pelo leitor: SELECT AID, SELECT FILE (CC e NDEF) e READ BINARY.
 */
object NdefTag {
  val AID = byteArrayOf(
    0xD2.toByte(), 0x76, 0x00, 0x00, 0x85.toByte(), 0x01, 0x01
  )

  private val OK = byteArrayOf(0x90.toByte(), 0x00)
  private val NOT_FOUND = byteArrayOf(0x6A, 0x82.toByte())
  private val UNSUPPORTED = byteArrayOf(0x6D, 0x00)
  private val FILE_CC = byteArrayOf(0xE1.toByte(), 0x03)
  private val FILE_NDEF = byteArrayOf(0xE1.toByte(), 0x04)

  /** Arquivo NDEF: 2 bytes de tamanho + a mensagem. `null` = nada para emitir. */
  @Volatile
  var content: ByteArray? = null

  private var selected: Int = NONE
  private const val NONE = 0
  private const val CC = 1
  private const val NDEF = 2

  /** Registro NDEF de texto (idioma "en"), no formato curto (payload < 256 bytes). */
  fun encodeText(text: String): ByteArray {
    val textBytes = text.toByteArray(Charsets.UTF_8)
    val payload = ByteArray(3 + textBytes.size)
    payload[0] = 0x02 // UTF-8, idioma com 2 letras
    payload[1] = 'e'.code.toByte()
    payload[2] = 'n'.code.toByte()
    System.arraycopy(textBytes, 0, payload, 3, textBytes.size)
    require(payload.size < 256) { "texto grande demais" }
    val record = ByteArray(4 + payload.size)
    record[0] = 0xD1.toByte() // MB | ME | SR | TNF=1 (well-known)
    record[1] = 0x01
    record[2] = payload.size.toByte()
    record[3] = 'T'.code.toByte()
    System.arraycopy(payload, 0, record, 4, payload.size)
    val file = ByteArray(2 + record.size)
    file[0] = (record.size shr 8).toByte()
    file[1] = record.size.toByte()
    System.arraycopy(record, 0, file, 2, record.size)
    return file
  }

  /** Lê o texto de um registro NDEF de texto (sem o prefixo de 2 bytes de tamanho). */
  fun decodeText(message: ByteArray): String? {
    if (message.size < 4) return null
    val header = message[0].toInt() and 0xFF
    if (header and 0x10 == 0) return null // só registros curtos
    val typeLen = message[1].toInt() and 0xFF
    val payloadLen = message[2].toInt() and 0xFF
    val start = 3 + typeLen
    if (message.size < start + payloadLen || typeLen != 1 || message[3] != 'T'.code.toByte()) return null
    val langLen = message[start].toInt() and 0x3F
    if (payloadLen < 1 + langLen) return null
    return String(message, start + 1 + langLen, payloadLen - 1 - langLen, Charsets.UTF_8)
  }

  fun reset() {
    selected = NONE
  }

  fun respond(command: ByteArray): ByteArray {
    if (command.size < 4) return UNSUPPORTED
    val ins = command[1].toInt() and 0xFF
    val p1 = command[2].toInt() and 0xFF
    val p2 = command[3].toInt() and 0xFF
    return when (ins) {
      0xA4 -> select(command, p1, p2)
      0xB0 -> read(command, p1, p2)
      else -> UNSUPPORTED
    }
  }

  private fun select(command: ByteArray, p1: Int, p2: Int): ByteArray {
    if (command.size < 5) return NOT_FOUND
    val length = command[4].toInt() and 0xFF
    if (command.size < 5 + length) return NOT_FOUND
    val data = command.copyOfRange(5, 5 + length)
    if (p1 == 0x04) { // por nome (AID)
      if (content == null || !data.contentEquals(AID)) return NOT_FOUND
      selected = NONE
      return OK
    }
    if (content == null) return NOT_FOUND
    return when {
      data.contentEquals(FILE_CC) -> { selected = CC; OK }
      data.contentEquals(FILE_NDEF) -> { selected = NDEF; OK }
      else -> NOT_FOUND
    }
  }

  private fun read(command: ByteArray, p1: Int, p2: Int): ByteArray {
    val file = when (selected) {
      CC -> capabilityContainer(content ?: return NOT_FOUND)
      NDEF -> content ?: return NOT_FOUND
      else -> return NOT_FOUND
    }
    val offset = (p1 shl 8) or p2
    val le = if (command.size > 4) (command[4].toInt() and 0xFF).let { if (it == 0) 256 else it } else 256
    if (offset > file.size) return NOT_FOUND
    val end = minOf(file.size, offset + le)
    return file.copyOfRange(offset, end) + OK
  }

  /** Container de capacidades: tamanho, versão 2.0, leitura livre, escrita proibida. */
  private fun capabilityContainer(ndefFile: ByteArray): ByteArray {
    val maxSize = ndefFile.size
    return byteArrayOf(
      0x00, 0x0F, // tamanho do CC
      0x20, // versão 2.0
      0x00, 0x3B, // máximo de bytes por leitura
      0x00, 0x34, // máximo de bytes por escrita
      0x04, 0x06, // TLV de controle do arquivo NDEF
      0xE1.toByte(), 0x04, // id do arquivo NDEF
      (maxSize shr 8).toByte(), maxSize.toByte(),
      0x00, // leitura livre
      0xFF.toByte() // sem escrita
    )
  }
}

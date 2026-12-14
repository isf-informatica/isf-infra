package com.isfinformatica.infrapoint.agent

import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Tiny HTTP client (no libraries) for the InfraPoint /easyreach API. */
class Api(private val base: String) {

    data class Res(val code: Int, val body: String) {
        val ok get() = code in 200..299
        fun json(): JSONObject = try { JSONObject(body) } catch (e: Exception) { JSONObject() }
    }

    private fun open(path: String, method: String, headers: Map<String, String>): HttpURLConnection {
        val c = URL(if (path.startsWith("http")) path else base + path).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 15000
        c.readTimeout = 30000
        c.setRequestProperty("Accept", "application/json")
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        return c
    }

    private fun read(c: HttpURLConnection): Res {
        val code = c.responseCode
        val stream = if (code in 200..399) c.inputStream else c.errorStream
        val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
        c.disconnect()
        return Res(code, body)
    }

    fun get(path: String, headers: Map<String, String> = emptyMap()): Res = try {
        read(open(path, "GET", headers))
    } catch (e: Exception) { Res(-1, e.message ?: "network error") }

    fun post(path: String, json: JSONObject): Res = try {
        val c = open(path, "POST", mapOf("Content-Type" to "application/json"))
        c.doOutput = true
        c.outputStream.use { it.write(json.toString().toByteArray()) }
        read(c)
    } catch (e: Exception) { Res(-1, e.message ?: "network error") }

    /** Download to [dest]; returns lowercase SHA-256 hex, or null on failure. */
    fun download(path: String, dest: File): String? = try {
        val c = open(path, "GET", emptyMap())
        c.readTimeout = 300000
        if (c.responseCode != 200) { c.disconnect(); null } else {
            val md = MessageDigest.getInstance("SHA-256")
            c.inputStream.use { input ->
                dest.outputStream().use { out ->
                    val buf = ByteArray(1 shl 16)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n); md.update(buf, 0, n)
                    }
                }
            }
            c.disconnect()
            md.digest().joinToString("") { "%02x".format(it) }
        }
    } catch (e: Exception) { null }
}

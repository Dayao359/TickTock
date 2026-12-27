package org.ticktock.app.ai

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Coroutine
import java.io.InterruptedIOException
import java.net.Inet4Address
import java.net.InetAddress
import java.net.Proxy
import java.net.UnknownHostException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.CookieJar
import okhttp3.Dns
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

private class BlockedDestination : UnknownHostException()

// Filter the actual addresses used by the socket, not a separate preflight lookup.
private fun publicAddress(ip: InetAddress): Boolean {
  if (ip.isAnyLocalAddress || ip.isLoopbackAddress || ip.isLinkLocalAddress ||
    ip.isSiteLocalAddress || ip.isMulticastAddress) return false
  val bytes = ip.address
  val a = bytes[0].toInt() and 255
  val b = bytes[1].toInt() and 255
  val c = bytes[2].toInt() and 255
  if (ip is Inet4Address) {
    return a in 1..223 && !(a == 100 && b in 64..127) &&
      !(a == 192 && (b == 0 || b == 88 && c == 99)) &&
      !(a == 198 && (b in 18..19 || b == 51 && c == 100)) &&
      !(a == 203 && b == 0 && c == 113)
  }
  // Global unicast, excluding transition ranges and documentation prefixes.
  return a in 32..63 && !(a == 32 && (b == 2 || b == 1 &&
    (c <= 1 || c == 13 && bytes[3].toInt() and 255 == 184)))
}

class AiTransportModule : Module() {
  private val pending = ConcurrentHashMap<String, Call>()
  private val client by lazy {
    OkHttpClient.Builder()
      .proxy(Proxy.NO_PROXY)
      .cookieJar(CookieJar.NO_COOKIES)
      .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
      .connectTimeout(12, TimeUnit.SECONDS).callTimeout(45, TimeUnit.SECONDS)
      .readTimeout(40, TimeUnit.SECONDS)
      .dns(object : Dns {
        override fun lookup(hostname: String): List<InetAddress> {
          val results = Dns.SYSTEM.lookup(hostname)
          if (results.isEmpty() || results.any { !publicAddress(it) }) throw BlockedDestination()
          return results
        }
      }).build()
  }

  override fun definition() = ModuleDefinition {
    Name("TickTockAiTransport")
    Function("cancel") { id: String -> pending[id]?.cancel() }
    OnDestroy { pending.values.forEach { it.cancel() } }
    AsyncFunction("send") Coroutine { id: String, base: String, key: String, payload: String ->
      withContext(Dispatchers.IO) { execute(id, base, key, payload) }
    }
  }

  private fun execute(id: String, base: String, key: String, payload: String): Map<String, Any> {
    fun result(status: Int, body: String = "") = mapOf<String, Any>("status" to status, "body" to body)
    val baseUrl = base.toHttpUrlOrNull() ?: return result(-2)
    if (!baseUrl.isHttps || baseUrl.username.isNotEmpty() || baseUrl.password.isNotEmpty() ||
      baseUrl.query != null || baseUrl.fragment != null || base.contains('@') ||
      baseUrl.host.matches(Regex("[0-9.]+")) || baseUrl.host.contains(':') ||
      !baseUrl.host.contains('.') || baseUrl.host.endsWith(".local") ||
      !key.matches(Regex("[!-~]{1,2048}")) || payload.length > 12000) return result(-2)
    val models = payload.isEmpty()
    val url = baseUrl.newBuilder().addPathSegments(if (models) "models" else "chat/completions").build()
    val request = Request.Builder().url(url).header("Authorization", "Bearer $key")
      .header("Accept", "application/json").header("Cache-Control", "no-store")
    if (!models) request.post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
    val call = client.newCall(request.build())
    if (pending.putIfAbsent(id, call) != null) return result(-1)
    try {
      call.execute().use { response ->
        if (!response.isSuccessful) return result(response.code)
        val source = response.body?.source() ?: return result(-4)
        val limit = if (models) 1024L * 1024 else 64L * 1024
        if (source.request(limit + 1)) return result(-4)
        val body = source.readUtf8()
        if (body.contains(key)) return result(-4)
        return result(response.code, body)
      }
    } catch (_: BlockedDestination) {
      return result(-2)
    } catch (_: SSLException) {
      return result(-3)
    } catch (_: InterruptedIOException) {
      return result(-5)
    } catch (_: Exception) {
      return result(-1)
    } finally {
      pending.remove(id)
    }
  }
}

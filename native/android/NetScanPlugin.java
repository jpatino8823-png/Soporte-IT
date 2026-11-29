package com.soporteit.cctv;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.RouteInfo;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.ConnectException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Inet4Address;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * Escaneo de red local: prueba conexiones TCP a cada IP y puerto.
 * - Puerto abierto: la conexión se completa.
 * - Puerto cerrado pero "rechazado": el equipo existe y respondió (también cuenta como encendido).
 * - Sin respuesta: se considera apagado o filtrado.
 */
@CapacitorPlugin(name = "NetScan")
public class NetScanPlugin extends Plugin {

    private static final int MAX_THREADS = 96;

    @PluginMethod
    public void getNetworkInfo(PluginCall call) {
        JSObject out = new JSObject();
        JSArray dns = new JSArray();
        String ip = null;
        String gateway = null;
        int prefix = -1;
        boolean wifi = false;
        boolean connected = false;
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            Network net = cm == null ? null : cm.getActiveNetwork();
            if (net != null) {
                connected = true;
                NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                wifi = caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
                LinkProperties lp = cm.getLinkProperties(net);
                if (lp != null) {
                    for (LinkAddress la : lp.getLinkAddresses()) {
                        InetAddress a = la.getAddress();
                        if (a instanceof Inet4Address && !a.isLoopbackAddress()) {
                            ip = a.getHostAddress();
                            prefix = la.getPrefixLength();
                            break;
                        }
                    }
                    for (RouteInfo r : lp.getRoutes()) {
                        if (r.isDefaultRoute() && r.getGateway() instanceof Inet4Address) {
                            gateway = r.getGateway().getHostAddress();
                            break;
                        }
                    }
                    for (InetAddress d : lp.getDnsServers()) {
                        if (d instanceof Inet4Address) dns.put(d.getHostAddress());
                    }
                }
            }
        } catch (Exception e) {
            call.reject("No se pudo leer la red: " + e.getMessage());
            return;
        }
        out.put("connected", connected);
        out.put("wifi", wifi);
        out.put("ip", ip);
        out.put("prefix", prefix < 0 ? null : prefix);
        out.put("gateway", gateway);
        out.put("dns", dns);
        call.resolve(out);
    }

    private static class PortOutcome {
        final String ip;
        final int port;
        boolean open;
        boolean refused;
        long ms = -1;

        PortOutcome(String ip, int port) {
            this.ip = ip;
            this.port = port;
        }
    }

    private static class HostAgg {
        volatile boolean alive;
        volatile long bestMs = -1;
        final List<Integer> open = new ArrayList<>();
    }

    @PluginMethod
    public void scanHosts(PluginCall call) {
        JSArray hostsArr = call.getArray("hosts");
        JSArray portsArr = call.getArray("ports");
        final int timeout = call.getInt("timeoutMs", 500);
        final boolean resolveNames = Boolean.TRUE.equals(call.getBoolean("resolveNames", false));
        if (hostsArr == null || hostsArr.length() == 0) {
            call.reject("Faltan las direcciones IP a revisar.");
            return;
        }
        final List<String> hosts = new ArrayList<>();
        for (int i = 0; i < hostsArr.length(); i++) hosts.add(hostsArr.optString(i));
        final List<Integer> ports = new ArrayList<>();
        if (portsArr != null) for (int i = 0; i < portsArr.length(); i++) ports.add(portsArr.optInt(i));

        final ConcurrentHashMap<String, HostAgg> agg = new ConcurrentHashMap<>();
        for (String h : hosts) agg.put(h, new HostAgg());

        ExecutorService pool = Executors.newFixedThreadPool(Math.max(1, Math.min(MAX_THREADS, hosts.size() * Math.max(1, ports.size()))));
        try {
            List<Future<PortOutcome>> futures = new ArrayList<>();
            for (final String ip : hosts) {
                for (final int port : ports) {
                    futures.add(pool.submit(new Callable<PortOutcome>() {
                        @Override
                        public PortOutcome call() {
                            return probe(ip, port, timeout);
                        }
                    }));
                }
            }
            // Además de los puertos: "ping" (ICMP si Android lo permite; si no, eco TCP). Detecta teléfonos y equipos sin puertos abiertos.
            final ConcurrentHashMap<String, Long> pings = new ConcurrentHashMap<>();
            List<Future<?>> pf = new ArrayList<>();
            for (final String ip : hosts) {
                pf.add(pool.submit(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            long t0 = System.nanoTime();
                            if (InetAddress.getByName(ip).isReachable(Math.max(300, timeout))) pings.put(ip, (System.nanoTime() - t0) / 1_000_000L);
                        } catch (Exception ignored) {
                        }
                    }
                }));
            }
            for (Future<?> f : pf) {
                try {
                    f.get(timeout + 3000L, TimeUnit.MILLISECONDS);
                } catch (Exception ignored) {
                    f.cancel(true);
                }
            }
            for (java.util.Map.Entry<String, Long> e : pings.entrySet()) {
                HostAgg a = agg.get(e.getKey());
                if (a == null) continue;
                synchronized (a) {
                    a.alive = true;
                    if (a.bestMs < 0) a.bestMs = e.getValue();
                }
            }
            for (Future<PortOutcome> f : futures) {
                try {
                    PortOutcome o = f.get(timeout + 3000L, TimeUnit.MILLISECONDS);
                    HostAgg a = agg.get(o.ip);
                    if (a == null) continue;
                    synchronized (a) {
                        if (o.open) {
                            a.alive = true;
                            a.open.add(o.port);
                        } else if (o.refused) {
                            a.alive = true;
                        }
                        if ((o.open || o.refused) && o.ms >= 0 && (a.bestMs < 0 || o.ms < a.bestMs)) a.bestMs = o.ms;
                    }
                } catch (Exception ignored) {
                    // una prueba que no responde no detiene el escaneo
                }
            }

            // Nombre y MAC (opcional): NetBIOS (PC Windows, trae la MAC), mDNS (Apple, Android, TV, impresoras) y DNS inverso.
            final ConcurrentHashMap<String, String> names = new ConcurrentHashMap<>();
            final ConcurrentHashMap<String, String> macs = new ConcurrentHashMap<>();
            if (resolveNames) {
                List<Future<?>> nf = new ArrayList<>();
                for (final String ip : hosts) {
                    if (!agg.get(ip).alive) continue;
                    nf.add(pool.submit(new Runnable() {
                        @Override
                        public void run() {
                            String[] nb = netbios(ip);
                            if (nb != null) {
                                if (nb[0] != null) names.put(ip, nb[0]);
                                if (nb[1] != null) macs.put(ip, nb[1]);
                            }
                            if (!names.containsKey(ip)) {
                                String m = mdnsName(ip);
                                if (m != null) names.put(ip, m);
                            }
                            if (!names.containsKey(ip)) {
                                try {
                                    String n = InetAddress.getByName(ip).getCanonicalHostName();
                                    if (n != null && !n.equals(ip)) names.put(ip, n);
                                } catch (Exception ignored) {
                                }
                            }
                        }
                    }));
                }
                for (Future<?> f : nf) {
                    try {
                        f.get(3000, TimeUnit.MILLISECONDS);
                    } catch (Exception ignored) {
                        f.cancel(true);
                    }
                }
            }
            // Tabla ARP del teléfono (Android 10 o superior suele bloquearla; si se puede leer, se muestra la MAC).
            java.util.Map<String, String> arp = readArp();

            JSArray results = new JSArray();
            for (String ip : hosts) {
                HostAgg a = agg.get(ip);
                JSObject r = new JSObject();
                r.put("ip", ip);
                r.put("alive", a.alive);
                r.put("latencyMs", a.bestMs >= 0 ? (Object) a.bestMs : null);
                JSArray open = new JSArray();
                synchronized (a) {
                    java.util.Collections.sort(a.open);
                    for (int p : a.open) open.put(p);
                }
                r.put("open", open);
                String n = names.get(ip);
                if (n != null) r.put("hostname", n);
                String mac = macs.get(ip);
                if (mac == null) mac = arp.get(ip);
                if (mac != null) r.put("mac", mac);
                results.put(r);
            }
            JSObject out = new JSObject();
            out.put("results", results);
            call.resolve(out);
        } finally {
            pool.shutdownNow();
        }
    }

    /** Lee /proc/net/arp: IP -> MAC (vacío si Android no lo permite). */
    private static java.util.Map<String, String> readArp() {
        java.util.Map<String, String> m = new java.util.HashMap<>();
        try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.FileReader("/proc/net/arp"))) {
            String line = r.readLine(); // encabezado
            while ((line = r.readLine()) != null) {
                String[] p = line.trim().split("\\s+");
                if (p.length >= 4 && p[3].matches("([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}") && !p[3].equals("00:00:00:00:00:00") && !"0x0".equals(p[2])) {
                    m.put(p[0], p[3].toUpperCase());
                }
            }
        } catch (Exception ignored) {
        }
        return m;
    }

    /** Consulta NetBIOS (UDP 137). Devuelve {nombre, MAC} o null si el equipo no responde. */
    private static String[] netbios(String ip) {
        java.net.DatagramSocket ds = null;
        try {
            byte[] q = new byte[50];
            q[4] = 0; q[5] = 1; // una pregunta
            q[12] = 0x20;
            q[13] = 'C'; q[14] = 'K';
            for (int i = 15; i < 45; i++) q[i] = 'A';
            q[45] = 0;
            q[46] = 0; q[47] = 0x21; q[48] = 0; q[49] = 1;
            ds = new java.net.DatagramSocket();
            ds.setSoTimeout(700);
            ds.send(new java.net.DatagramPacket(q, q.length, InetAddress.getByName(ip), 137));
            byte[] buf = new byte[600];
            java.net.DatagramPacket resp = new java.net.DatagramPacket(buf, buf.length);
            ds.receive(resp);
            int len = resp.getLength();
            int off = 12;
            while (off < len && buf[off] != 0) off += (buf[off] & 0xFF) + 1;
            off += 1 + 10; // fin del nombre + tipo, clase, TTL y longitud
            if (off >= len) return null;
            int n = buf[off] & 0xFF;
            off++;
            String name = null;
            for (int i = 0; i < n && off + 18 <= len; i++, off += 18) {
                int suffix = buf[off + 15] & 0xFF;
                int flags = ((buf[off + 16] & 0xFF) << 8) | (buf[off + 17] & 0xFF);
                if (name == null && suffix == 0 && (flags & 0x8000) == 0) name = new String(buf, off, 15, "US-ASCII").trim();
            }
            String mac = null;
            if (off + 6 <= len) {
                StringBuilder sb = new StringBuilder();
                boolean zero = true;
                for (int i = 0; i < 6; i++) {
                    int b = buf[off + i] & 0xFF;
                    if (b != 0) zero = false;
                    if (i > 0) sb.append(':');
                    sb.append(String.format("%02X", b));
                }
                if (!zero) mac = sb.toString();
            }
            if (name == null && mac == null) return null;
            return new String[] { name, mac };
        } catch (Exception e) {
            return null;
        } finally {
            if (ds != null) ds.close();
        }
    }

    /** Pregunta por mDNS (UDP 5353) el nombre de un equipo; responden muchos teléfonos, TV e impresoras. */
    private static String mdnsName(String ip) {
        java.net.DatagramSocket ds = null;
        try {
            String[] o = ip.split("\\.");
            if (o.length != 4) return null;
            java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
            b.write(new byte[] { 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0 });
            for (int i = 3; i >= 0; i--) {
                byte[] t = o[i].getBytes("US-ASCII");
                b.write(t.length);
                b.write(t);
            }
            for (String l : new String[] { "in-addr", "arpa" }) {
                b.write(l.length());
                b.write(l.getBytes("US-ASCII"));
            }
            b.write(0);
            b.write(new byte[] { 0, 12, (byte) 0x80, 1 }); // PTR, clase IN con respuesta directa
            byte[] q = b.toByteArray();
            ds = new java.net.DatagramSocket();
            ds.setSoTimeout(700);
            ds.send(new java.net.DatagramPacket(q, q.length, InetAddress.getByName(ip), 5353));
            byte[] buf = new byte[1500];
            java.net.DatagramPacket resp = new java.net.DatagramPacket(buf, buf.length);
            ds.receive(resp);
            int len = resp.getLength();
            int an = ((buf[6] & 0xFF) << 8) | (buf[7] & 0xFF);
            int qd = ((buf[4] & 0xFF) << 8) | (buf[5] & 0xFF);
            if (an < 1) return null;
            int off = 12;
            for (int i = 0; i < qd; i++) off = skipName(buf, off) + 4;
            off = skipName(buf, off); // nombre de la respuesta
            int type = ((buf[off] & 0xFF) << 8) | (buf[off + 1] & 0xFF);
            off += 10;
            if (type != 12 || off >= len) return null;
            String n = readName(buf, off, 0);
            if (n == null || n.isEmpty()) return null;
            return n.endsWith(".local") ? n.substring(0, n.length() - 6) : n;
        } catch (Exception e) {
            return null;
        } finally {
            if (ds != null) ds.close();
        }
    }

    private static int skipName(byte[] b, int off) {
        while (off < b.length) {
            int l = b[off] & 0xFF;
            if (l == 0) return off + 1;
            if ((l & 0xC0) == 0xC0) return off + 2;
            off += l + 1;
        }
        return off;
    }

    private static String readName(byte[] b, int off, int depth) {
        if (depth > 8) return null;
        StringBuilder sb = new StringBuilder();
        while (off < b.length) {
            int l = b[off] & 0xFF;
            if (l == 0) break;
            if ((l & 0xC0) == 0xC0) {
                String rest = readName(b, ((l & 0x3F) << 8) | (b[off + 1] & 0xFF), depth + 1);
                if (rest != null) sb.append(sb.length() > 0 ? "." : "").append(rest);
                break;
            }
            if (off + 1 + l > b.length) break;
            if (sb.length() > 0) sb.append('.');
            sb.append(new String(b, off + 1, l, java.nio.charset.StandardCharsets.UTF_8));
            off += l + 1;
        }
        return sb.toString();
    }

    private static PortOutcome probe(String ip, int port, int timeoutMs) {
        PortOutcome o = new PortOutcome(ip, port);
        Socket s = new Socket();
        long t0 = System.nanoTime();
        try {
            s.connect(new InetSocketAddress(ip, port), timeoutMs);
            o.open = true;
            o.ms = (System.nanoTime() - t0) / 1_000_000L;
        } catch (SocketTimeoutException e) {
            // sin respuesta
        } catch (ConnectException e) {
            String m = e.getMessage() == null ? "" : e.getMessage().toLowerCase();
            if (m.contains("refused") || m.contains("econnrefused")) {
                o.refused = true;
                o.ms = (System.nanoTime() - t0) / 1_000_000L;
            }
        } catch (Exception e) {
            // sin ruta, red no disponible, etc.
        } finally {
            try {
                s.close();
            } catch (Exception ignored) {
            }
        }
        return o;
    }
}

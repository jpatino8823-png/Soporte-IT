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

            // Nombres de equipo (opcional): se resuelven en paralelo y con tiempo límite.
            final ConcurrentHashMap<String, String> names = new ConcurrentHashMap<>();
            if (resolveNames) {
                List<Future<?>> nf = new ArrayList<>();
                for (final String ip : hosts) {
                    if (!agg.get(ip).alive) continue;
                    nf.add(pool.submit(new Runnable() {
                        @Override
                        public void run() {
                            try {
                                String n = InetAddress.getByName(ip).getCanonicalHostName();
                                if (n != null && !n.equals(ip)) names.put(ip, n);
                            } catch (Exception ignored) {
                            }
                        }
                    }));
                }
                for (Future<?> f : nf) {
                    try {
                        f.get(1500, TimeUnit.MILLISECONDS);
                    } catch (Exception ignored) {
                        f.cancel(true);
                    }
                }
            }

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
                results.put(r);
            }
            JSObject out = new JSObject();
            out.put("results", results);
            call.resolve(out);
        } finally {
            pool.shutdownNow();
        }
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

import { getCurrentSession } from "@/lib/auth";
import { getEventBus, type BusEvent } from "@/lib/events";
import { ensureWatchdogStarted, runWatchdogTick } from "@/lib/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) {
    return new Response("Authentication required", { status: 401 });
  }

  ensureWatchdogStarted();
  runWatchdogTick();

  const encoder = new TextEncoder();
  const bus = getEventBus();

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: BusEvent) => {
        // Hospital users only receive events relevant to their own hospital or global traffic
        if (
          session.role === "hospital" &&
          event.hospitalId &&
          event.hospitalId !== session.hospitalId
        ) {
          return;
        }
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      const onEvent = (event: BusEvent) => send(event);
      bus.on("rr-event", onEvent);

      send({ type: "heartbeat", timestamp: new Date().toISOString() });

      const keepAlive = setInterval(() => {
        send({ type: "heartbeat", timestamp: new Date().toISOString() });
      }, 15_000);

      const cleanup = () => {
        clearInterval(keepAlive);
        bus.off("rr-event", onEvent);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      request.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

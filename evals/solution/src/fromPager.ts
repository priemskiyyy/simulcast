import { createRealtimeAdapter } from "@priemskiyyy/simulcast";
import type { ConnectionState } from "@priemskiyyy/simulcast";
import type { Page, Pager, PagerState } from "src/pager";

const STATES: Record<PagerState, ConnectionState> = {
  dialing: "connecting",
  online: "connected",
  asleep: "connecting",
  "cut off": "disconnected",
};

export const fromPager = ({ createPager }: { createPager: () => Pager }) =>
  createRealtimeAdapter<Pager, Page, null>({
    name: "pager",
    connect: (observer) => {
      const pager = createPager();
      const stop = pager.onState((state) => observer.state(STATES[state]));
      observer.state(STATES[pager.state]);

      return {
        native: pager,
        subscribe: ({ channel, observer: ward }) => {
          ward.state(
            pager.state === "cut off" ? "unsubscribed" : "subscribing",
          );

          const leave = pager.join(channel, {
            joined: ({ replayed }) =>
              ward.state("subscribed", { recovered: replayed }),
            lost: () => ward.state("subscribing"),
            refused: (reason) => {
              ward.error({ error: reason });
              ward.state("unsubscribed");
            },
            page: (page) =>
              ward.publication({
                event: page.kind,
                data: page.text,
                native: page,
              }),
          });

          return { native: null, dispose: leave };
        },
        dispose: () => {
          stop();
          pager.close();
        },
      };
    },
  });

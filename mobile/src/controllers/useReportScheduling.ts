import { useCallback, useEffect } from "react";
import { InteractionManager } from "react-native";
import { AppScreenKey, LocalOrder } from "../types";

interface UseReportSchedulingInput {
  activeScreen: AppScreenKey;
  reportOrdersSyncVersionRef: React.RefObject<number>;
  heavyReportScreenVersionRef: React.RefObject<number>;
  orders: LocalOrder[];
  setReportOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  setHeavyReportScreen: React.Dispatch<React.SetStateAction<AppScreenKey>>;
}

export function useReportScheduling(input: UseReportSchedulingInput) {
  const {
    activeScreen, reportOrdersSyncVersionRef, heavyReportScreenVersionRef, orders, setReportOrders, 
    setHeavyReportScreen, 
  } = input;

  const syncReportOrders = useCallback(
    (nextOrders: LocalOrder[], immediate = false) => {
      const version = reportOrdersSyncVersionRef.current + 1;
      reportOrdersSyncVersionRef.current = version;

      if (immediate) {
        setReportOrders(nextOrders);
        return;
      }

      InteractionManager.runAfterInteractions(() => {
        setTimeout(() => {
          if (reportOrdersSyncVersionRef.current === version) {
            setReportOrders(nextOrders);
          }
        }, 300);
      });
    },
    [],
  );

  useEffect(() => {
    syncReportOrders(orders, activeScreen !== "pos");
  }, [activeScreen, orders, syncReportOrders]);

  useEffect(() => {
    const version = heavyReportScreenVersionRef.current + 1;
    heavyReportScreenVersionRef.current = version;

    if (activeScreen === "pos") {
      setHeavyReportScreen("pos");
      return;
    }

    InteractionManager.runAfterInteractions(() => {
      setTimeout(() => {
        if (heavyReportScreenVersionRef.current === version) {
          setHeavyReportScreen(activeScreen);
        }
      }, 0);
    });
  }, [activeScreen]);
}

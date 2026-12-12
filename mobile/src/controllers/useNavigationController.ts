import { useCallback, useMemo } from "react";
import { Animated, PanResponder } from "react-native";
import { AppScreenKey } from "../types";
import { MobileNavItem, NavItem, OrderHistoryRow } from "../support/appSupport";

interface UseNavigationControllerInput {
  isDesktop: boolean;
  mobileNavDrawerWidth: number;
  activeScreen: AppScreenKey;
  setActiveScreen: React.Dispatch<React.SetStateAction<AppScreenKey>>;
  isPosProductReordering: boolean;
  selectedOrderInvoice: OrderHistoryRow | null;
  setIsMobileNavOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isMobileNavOpen: boolean;
  isMobileNavVisible: boolean;
  setIsMobileNavVisible: React.Dispatch<React.SetStateAction<boolean>>;
  mobileNavTranslateX: Animated.Value;
  mobileNavBackdropOpacity: Animated.Value;
  isAdmin: boolean;
}

export function useNavigationController(input: UseNavigationControllerInput) {
  const {
    isDesktop, mobileNavDrawerWidth, activeScreen, setActiveScreen, isPosProductReordering, 
    selectedOrderInvoice, setIsMobileNavOpen, isMobileNavOpen, isMobileNavVisible, 
    setIsMobileNavVisible, mobileNavTranslateX, mobileNavBackdropOpacity, isAdmin, 
  } = input;

  const navItems = useMemo<NavItem[]>(
    () => [
      { key: "pos", label: "نقطة البيع", subtitle: "بيع مباشر" },
      { key: "purchases", label: "المشتريات", subtitle: "استلام التوريدات" },
      { key: "expenses", label: "المصاريف", subtitle: "إدارة التكاليف" },
      { key: "employees", label: "الموظفون", subtitle: "رواتب وسحوبات" },
      { key: "settlement", label: "التسوية", subtitle: "إغلاق اليوم" },
      { key: "orders", label: "سجل الطلبات", subtitle: "مراجعة اليوم" },
    ],
    [],
  );

  const mobileNavItems = useMemo<MobileNavItem[]>(
    () => [
      ...navItems,
      ...(isAdmin
        ? ([
            { key: "admin", label: "لوحة التسوية", subtitle: "إدارة الفروع" },
          ] as MobileNavItem[])
        : []),
    ],
    [isAdmin, navItems],
  );

  const closeMobileNav = useCallback(() => {
    if (!isMobileNavVisible) {
      setIsMobileNavOpen(false);
      return;
    }

    setIsMobileNavOpen(false);
    Animated.parallel([
      Animated.timing(mobileNavTranslateX, {
        toValue: mobileNavDrawerWidth + 32,
        duration: 210,
        useNativeDriver: true,
      }),
      Animated.timing(mobileNavBackdropOpacity, {
        toValue: 0,
        duration: 210,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setIsMobileNavVisible(false);
      }
    });
  }, [
    isMobileNavVisible,
    mobileNavBackdropOpacity,
    mobileNavDrawerWidth,
    mobileNavTranslateX,
  ]);

  const openMobileNav = useCallback(() => {
    if (isDesktop || isMobileNavOpen) {
      return;
    }

    setIsMobileNavVisible(true);
    setIsMobileNavOpen(true);
    mobileNavTranslateX.setValue(mobileNavDrawerWidth + 32);
    mobileNavBackdropOpacity.setValue(0);
    Animated.parallel([
      Animated.timing(mobileNavTranslateX, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(mobileNavBackdropOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [
    isDesktop,
    isMobileNavOpen,
    mobileNavBackdropOpacity,
    mobileNavDrawerWidth,
    mobileNavTranslateX,
  ]);

  const toggleMobileNav = useCallback(() => {
    if (isMobileNavOpen) {
      closeMobileNav();
      return;
    }

    openMobileNav();
  }, [closeMobileNav, isMobileNavOpen, openMobileNav]);

  const activeScreenLabel = useMemo(() => {
    if (activeScreen === "admin") {
      return "لوحة التسوية";
    }

    return (
      navItems.find((item) => item.key === activeScreen)?.label ?? "الصفحات"
    );
  }, [activeScreen, navItems]);

  const swipeScreens = useMemo<AppScreenKey[]>(
    () => [
      ...navItems.map((item) => item.key),
      ...(isAdmin ? (["admin"] as AppScreenKey[]) : []),
    ],
    [isAdmin, navItems],
  );

  const moveScreenBySwipe = useCallback(
    (direction: "NEXT" | "PREV") => {
      if (swipeScreens.length === 0) {
        return;
      }

      const currentIndex = swipeScreens.indexOf(activeScreen);
      const safeIndex = currentIndex === -1 ? 0 : currentIndex;
      const delta = direction === "NEXT" ? 1 : -1;
      const nextIndex =
        (safeIndex + delta + swipeScreens.length) % swipeScreens.length;
      setActiveScreen(swipeScreens[nextIndex]);
    },
    [activeScreen, swipeScreens],
  );

  const swipePanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => {
          if (
            isDesktop ||
            selectedOrderInvoice !== null ||
            isMobileNavOpen ||
            isMobileNavVisible ||
            isPosProductReordering
          ) {
            return false;
          }

          const absDx = Math.abs(gestureState.dx);
          const absDy = Math.abs(gestureState.dy);
          return absDx > 24 && absDx > absDy * 1.25;
        },
        onPanResponderRelease: (_, gestureState) => {
          if (
            Math.abs(gestureState.dx) < 42 ||
            Math.abs(gestureState.dx) <= Math.abs(gestureState.dy)
          ) {
            return;
          }

          if (gestureState.dx < 0) {
            moveScreenBySwipe("PREV");
            return;
          }

          moveScreenBySwipe("NEXT");
        },
      }),
    [
      isDesktop,
      isMobileNavOpen,
      isMobileNavVisible,
      isPosProductReordering,
      moveScreenBySwipe,
      selectedOrderInvoice,
    ],
  );

  return {
    navItems, mobileNavItems, closeMobileNav, toggleMobileNav, activeScreenLabel, swipePanResponder, 
  };
}

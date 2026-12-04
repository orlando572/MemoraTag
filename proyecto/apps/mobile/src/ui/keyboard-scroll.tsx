import { createContext, forwardRef, useCallback, useContext, useImperativeHandle, useMemo, useRef, type ReactNode } from 'react';
import { Keyboard, ScrollView, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';

/** Space kept above and below the revealed field. */
const MARGIN = 16;
/** Longest wait for the keyboard before scrolling anyway (it may already be open). */
const KEYBOARD_WAIT_MS = 400;

type Reveal = (field: View) => void;
const RevealContext = createContext<Reveal | null>(null);

/** Inside a KeyboardScrollView, scrolls `field` into view (used by TextField on focus). Outside, does nothing. */
export function useRevealOnFocus(): Reveal | null {
  return useContext(RevealContext);
}

/**
 * ScrollView that keeps the focused TextField visible above the keyboard. Android shrinks the window
 * (softwareKeyboardLayoutMode «resize»), but a ScrollView does not move to the focused input by itself,
 * so a field in the middle or bottom of a screen ends up under the keyboard.
 */
export const KeyboardScrollView = forwardRef<ScrollView, ScrollViewProps & { children: ReactNode }>(function KeyboardScrollView({ onScroll, onLayout, children, ...props }, ref) {
  const scroll = useRef<ScrollView>(null);
  const inner = useRef<View>(null);
  const offset = useRef(0);
  const height = useRef(0);
  useImperativeHandle(ref, () => scroll.current as ScrollView);

  const reveal = useCallback<Reveal>((field) => {
    const move = () => {
      if (!inner.current) return;
      field.measureLayout(inner.current, (_x, y, _w, h) => {
        const top = y - MARGIN;
        const bottom = y + h + MARGIN;
        if (top < offset.current) scroll.current?.scrollTo({ y: Math.max(0, top), animated: true });
        else if (bottom > offset.current + height.current) scroll.current?.scrollTo({ y: Math.min(top, bottom - height.current), animated: true });
      }, () => {});
    };
    // Measure once the keyboard is up and the window has shrunk.
    let done = false;
    const run = () => { if (done) return; done = true; sub.remove(); clearTimeout(timer); setTimeout(move, 60); };
    const sub = Keyboard.addListener('keyboardDidShow', run);
    const timer = setTimeout(run, Keyboard.isVisible() ? 0 : KEYBOARD_WAIT_MS);
  }, []);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => { offset.current = e.nativeEvent.contentOffset.y; onScroll?.(e); }, [onScroll]);
  const handleLayout = useCallback((e: LayoutChangeEvent) => { height.current = e.nativeEvent.layout.height; onLayout?.(e); }, [onLayout]);
  const value = useMemo(() => reveal, [reveal]);

  return <RevealContext.Provider value={value}>
    <ScrollView ref={scroll} innerViewRef={inner as React.RefObject<View>} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} {...props} onScroll={handleScroll} onLayout={handleLayout}>
      {children}
    </ScrollView>
  </RevealContext.Provider>;
});

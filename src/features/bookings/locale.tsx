import { LocaleTextProvider } from "@cadence/screen-ui";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { translate, type MessageKey } from "../../i18n/messages";

interface LocaleContextValue {
  locale: "en" | "zh-TW";
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "en",
  t: (key, vars) => translate("en", key, vars),
});

const zhScreenUi: Record<string, string> = {
  Close: "關閉",
  Cancel: "取消",
  Confirm: "確認",
  Loading: "載入中",
  Retry: "重試",
  Previous: "上一頁",
  Next: "下一頁",
};

export function BookingsLocaleProvider({
  locale,
  children,
}: {
  locale: "en" | "zh-TW";
  children: ReactNode;
}) {
  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      t: (key, vars) => translate(locale, key, vars),
    }),
    [locale],
  );
  const screenUiTranslate = useMemo<((english: string) => string) | null>(
    () => (locale === "zh-TW" ? (english) => zhScreenUi[english] ?? english : null),
    [locale],
  );
  return (
    <LocaleContext.Provider value={value}>
      <LocaleTextProvider value={screenUiTranslate}>{children}</LocaleTextProvider>
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

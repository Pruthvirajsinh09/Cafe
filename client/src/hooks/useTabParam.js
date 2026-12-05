import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useTabParam(defaultTab, validTabs = []) {
  const [searchParams, setSearchParams] = useSearchParams();
  const param = searchParams.get('tab');
  const activeTab = param && (validTabs.length === 0 || validTabs.includes(param)) ? param : defaultTab;

  const setActiveTab = useCallback(
    (nextTab) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', nextTab);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  return [activeTab, setActiveTab];
}

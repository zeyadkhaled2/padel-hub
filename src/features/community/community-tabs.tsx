'use client';

import { useState, useTransition, type MouseEvent } from 'react';
import { Award, Lightbulb } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import styles from './community.module.css';

export function CommunityTabs({
  activeTab,
  tabsLabel,
  ideasLabel,
  rewardsLabel,
}: {
  activeTab: 'ideas' | 'rewards';
  tabsLabel: string;
  ideasLabel: string;
  rewardsLabel: string;
}) {
  const router = useRouter();
  const [pendingTab, setPendingTab] = useState<'ideas' | 'rewards' | null>(null);
  const [prevActiveTab, setPrevActiveTab] = useState(activeTab);
  const [, startTransition] = useTransition();

  if (prevActiveTab !== activeTab) {
    setPrevActiveTab(activeTab);
    setPendingTab(null);
  }

  const displayedTab = pendingTab ?? activeTab;

  function handleTabClick(
    event: MouseEvent<HTMLAnchorElement>,
    target: 'ideas' | 'rewards',
    href: string,
  ) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    if (target === displayedTab) return;
    event.preventDefault();
    setPendingTab(target);
    startTransition(() => {
      router.push(href);
    });
  }

  return (
    <nav className={styles.tabBar} aria-label={tabsLabel}>
      <Link
        href="/community"
        className={styles.tabLink}
        aria-current={displayedTab === 'ideas' ? 'page' : undefined}
        onClick={(event) => handleTabClick(event, 'ideas', '/community')}
      >
        <Lightbulb size={16} aria-hidden />
        <span>{ideasLabel}</span>
      </Link>
      <Link
        href="/community?tab=rewards"
        className={styles.tabLink}
        aria-current={displayedTab === 'rewards' ? 'page' : undefined}
        onClick={(event) => handleTabClick(event, 'rewards', '/community?tab=rewards')}
      >
        <Award size={16} aria-hidden />
        <span>{rewardsLabel}</span>
      </Link>
    </nav>
  );
}

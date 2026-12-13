"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePlayer, bindAudio, consumeResumeSeek, consumeSkipExempt, type ViewId } from "@/store/player";
import { usePlayhead } from "@/store/playhead";
import { TitleBar } from "@/components/auralis/TitleBar";
import { Sidebar } from "@/components/auralis/Sidebar";
import { PlayerBar } from "@/components/auralis/PlayerBar";
import { NowPlayingPanel } from "@/components/auralis/NowPlayingPanel";
import { ContextMenuHost } from "@/components/auralis/ContextMenu";
import { ToastHost } from "@/components/auralis/Toast";
import { StickyViewHeader } from "@/components/auralis/StickyViewHeader";
import { HomeView } from "@/components/auralis/views/HomeView";

// Root-tab views beyond Home are code-split: they render only after a tab tap,
// so their code leaves the first-load JS (bundle budget, see scripts/check-bundle-size.mjs).
const BrowseView = dynamic(() => import("@/components/auralis/views/BrowseView").then((m) => m.BrowseView), { ssr: false });
const SearchView = dynamic(() => import("@/components/auralis/views/SearchView").then((m) => m.SearchView), { ssr: false });
const LibraryView = dynamic(() => import("@/components/auralis/views/LibraryView").then((m) => m.LibraryView), { ssr: false });
const FavoritesView = dynamic(() => import("@/components/auralis/views/FavoritesView").then((m) => m.FavoritesView), { ssr: false });
const RecentsView = dynamic(() => import("@/components/auralis/views/RecentsView").then((m) => m.RecentsView), { ssr: false });
const FoldersView = dynamic(() => import("@/components/auralis/views/FoldersView").then((m) => m.FoldersView), { ssr: false });
const RadioView = dynamic(() => import("@/components/auralis/views/RadioView").then((m) => m.RadioView), { ssr: false });

// Heavy / conditionally-mounted surfaces are code-split out of the initial bundle.
// They're "use client" overlays + secondary views (DetailView is the single biggest
// component), so ssr:false is natural and shrinks the first-load JS / TTI.
const FullscreenPlayer = dynamic(() => import("@/components/auralis/FullscreenPlayer").then((m) => m.FullscreenPlayer), { ssr: false });
const VisualizerOverlay = dynamic(() => import("@/components/auralis/VisualizerOverlay").then((m) => m.VisualizerOverlay), { ssr: false });
const CommandPalette = dynamic(() => import("@/components/auralis/CommandPalette").then((m) => m.CommandPalette), { ssr: false });
const KeyboardHelp = dynamic(() => import("@/components/auralis/KeyboardHelp").then((m) => m.KeyboardHelp), { ssr: false });
const DonateModal = dynamic(() => import("@/components/auralis/DonateReminder").then((m) => m.DonateModal), { ssr: false });
const InsightsView = dynamic(() => import("@/components/auralis/views/InsightsView").then((m) => m.InsightsView), { ssr: false });
const AlbumDetail = dynamic(() => import("@/components/auralis/views/DetailView").then((m) => m.AlbumDetail), { ssr: false });
const ArtistDetail = dynamic(() => import("@/components/auralis/views/DetailView").then((m) => m.ArtistDetail), { ssr: false });
const PlaylistDetail = dynamic(() => import("@/components/auralis/views/DetailView").then((m) => m.PlaylistDetail), { ssr: false });
const SettingsView = dynamic(() => import("@/components/auralis/views/DetailView").then((m) => m.SettingsView), { ssr: false });
import { useSync } from "@/store/sync";
import { useLibrary, useLibraryStore } from "@/store/library";
import { ensureAudioGraph, resumeAudioGraph, setGraphGain, dbToGain, fadeInGain } from "@/lib/auralis/audioGraph";
import { useStats } from "@/store/stats";
import { useRecap, monthKeyFr, monthLabelFr } from "@/store/reco";
import { api } from "@/lib/auralis/api";
import { trackTitle, trackArtist } from "@/lib/auralis/brand";
import { AuthGate } from "@/components/auralis/AuthGate";
import { MobileHeader } from "@/components/auralis/mobile/MobileHeader";
import { MobileDock } from "@/components/auralis/mobile/MobileDock";
import { SelectionBar } from "@/components/auralis/SelectionBar";
import { ErrorBoundary } from "@/components/auralis/ErrorBoundary";
import { RemoteLyricsOverlay } from "@/components/auralis/RemoteLyricsOverlay";
import { SyncManager } from "@/components/auralis/SyncManager";
import {
  mediaSupported,
  setMediaMetadata,
  setMediaHandlers,
  clearMediaHandlers,
  setMediaPlaybackState,
  setMediaPositionState,
} from "@/lib/auralis/nativeMedia";
import { useTabSwipe } from "@/lib/auralis/useTabSwipe";
import { useT } from "@/lib/auralis/i18n";
import { translate } from "@/lib/auralis/messages";
import { cn } from "@/lib/utils";

function AuralisShell() {
  const t = useT();
  // Atomic selectors instead of one whole-store subscription. Actions are stable
  // refs (selecting them never triggers a render), and we watch only the specific
  // values this shell actually uses — so unrelated state churn (toasts, favorites,
  // playcounts, context-menu opens, playlist edits) no longer re-renders the entire
  // app shell + active view on every change.
  const view = usePlayer((s) => s.view);
  const fullscreenPlayer = usePlayer((s) => s.fullscreenPlayer);
  const currentTrack = usePlayer((s) => s.currentTrack);
  const visualizerOpen = usePlayer((s) => s.visualizerOpen);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const normalization = usePlayer((s) => s.normalization);
  const crossfade = usePlayer((s) => s.crossfade);
  const sleepTimer = usePlayer((s) => s.sleepTimer);
  const lyricsOpen = usePlayer((s) => s.lyricsOpen);

  const togglePlay = usePlayer((s) => s.togglePlay);
  const playNext = usePlayer((s) => s.playNext);
  const playPrev = usePlayer((s) => s.playPrev);
  const seek = usePlayer((s) => s.seek);
  const seekRelative = usePlayer((s) => s.seekRelative);
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const cycleRepeat = usePlayer((s) => s.cycleRepeat);
  const toggleFullscreenPlayer = usePlayer((s) => s.toggleFullscreenPlayer);
  const setCommandOpen = usePlayer((s) => s.setCommandOpen);
  const setHelpOpen = usePlayer((s) => s.setHelpOpen);
  const toggleVisualizer = usePlayer((s) => s.toggleVisualizer);
  const notify = usePlayer((s) => s.notify);
  const hydrateFromServer = usePlayer((s) => s.hydrateFromServer);
  const fetchLyrics = usePlayer((s) => s.fetchLyrics);

  const mainRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const lastFadedTrack = useRef<string | null>(null);
  const playGenRef = useRef(0);
  // Direction of the last committed tab swipe ("next" = towards Rechercher,
  // "prev" = towards Accueil). Set by useTabSwipe on commit so the incoming
  // view slides in from the matching side; cleared after the animation window
  // so a later plain navigation falls back to the standard push animation.
  const [tabSwipeDir, setTabSwipeDir] = useState<"next" | "prev" | null>(null);
  useTabSwipe(mainRef, setTabSwipeDir);
  // Mounts the library loader + SSE scan stream; `status` lets us restore the last
  // session once the catalogue is available (to resolve track hashes).
  const { status: libStatus } = useLibrary();

  // Apply persisted local state after mount (avoids SSR hydration mismatch), then
  // reconcile with the server's shared state.
  useEffect(() => {
    void hydrateFromServer();
    void useStats.getState().fetchStats();
  }, [hydrateFromServer]);

  // Restore the last session (current track + queue, paused) once the library is
  // ready to resolve the saved hashes. No-ops if the user already started playing.
  useEffect(() => {
    if (libStatus === "ready") usePlayer.getState().restoreLastSession();
  }, [libStatus]);

  // End-of-month mood recap nudge: once a new month has started and the previous
  // month has listening data the user hasn't been shown yet, surface its recap
  // (Spotify-Wrapped style, but monthly). Fires at most once per month.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    void useRecap.getState().fetchRecap().then(() => {
      if (cancelled) return;
      const { months } = useRecap.getState();
      const thisMonth = monthKeyFr(Date.now());
      const elapsed = months.find((m) => m < thisMonth); // newest fully-elapsed month with data
      if (!elapsed) return;
      let seen = "";
      try { seen = window.localStorage.getItem("auralis.lastRecapSeen") || ""; } catch { /* unavailable */ }
      if (elapsed === seen) return;
      try { window.localStorage.setItem("auralis.lastRecapSeen", elapsed); } catch { /* unavailable */ }
      usePlayer.getState().notify(translate(usePlayer.getState().locale, "toast.recapReady", undefined, { month: monthLabelFr(elapsed, usePlayer.getState().locale) }), {
        tone: "info",
        action: {
          label: translate(usePlayer.getState().locale, "toast.viewAction"),
          run: () => { void useRecap.getState().fetchRecap(elapsed); usePlayer.getState().navigate("insights"); },
        },
      });
    });
    return () => { cancelled = true; };
  }, []);

  // Nudge to personalise the auto-generated admin password (flagged by AuthGate).
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (sessionStorage.getItem("auralis.pwNudge")) {
        sessionStorage.removeItem("auralis.pwNudge");
        usePlayer.getState().notify(translate(usePlayer.getState().locale, "toast.initialPassword"), {
          tone: "info",
          action: { label: translate(usePlayer.getState().locale, "nav.settings"), run: () => usePlayer.getState().navigate("settings") },
        });
      }
    } catch { /* sessionStorage unavailable */ }
  }, []);

  // Deep-link support: a PWA shortcut / shared link can open a specific view via
  // ?view= (navigation is client-side state, so we resolve it here on load).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const v = new URLSearchParams(window.location.search).get("view");
    const valid: ViewId[] = ["explore", "library", "favorites", "recents", "folders", "insights", "settings", "radio", "search"];
    if (v && (valid as string[]).includes(v)) {
      usePlayer.getState().navigate(v as ViewId);
      // The deep link is a one-shot entry point: strip the query (keeping any
      // other params) so a later reload doesn't re-force the view.
      const u = new URL(window.location.href);
      u.searchParams.delete("view");
      window.history.replaceState(null, "", u.pathname + u.search);
    }
  }, []);

  // Android back gesture / button (and iOS edge-swipe in the installed PWA):
  // in-app navigation is pure client state, so without history integration the
  // system back QUIT the app instead of popping to the previous view. We keep
  // one sentinel history entry between us and the app exit; every pop pops one
  // view (or closes the fullscreen player), then the sentinel is re-armed. When
  // there is nothing left to pop the sentinel is NOT re-armed, so the next back
  // exits as expected.
  useEffect(() => {
    if (typeof window === "undefined") return;
    // The sentinel marks the boundary between us and the app exit. Strict mode
    // double-mounts this effect, so the guard keeps exactly ONE entry.
    const armSentinel = () => {
      if (!(window.history.state as { auralis?: boolean } | null)?.auralis) {
        window.history.pushState({ auralis: true }, "");
      }
    };
    armSentinel();
    const onPopState = () => {
      const s = usePlayer.getState();
      const syncState = useSync.getState();
      if (s.contextMenu.open) {
        s.closeContextMenu();
      } else if (s.commandOpen) {
        s.setCommandOpen(false);
      } else if (s.helpOpen) {
        s.setHelpOpen(false);
      } else if (syncState.remoteLyricsOpen) {
        syncState.setRemoteLyricsOpen(false);
      } else if (s.visualizerOpen) {
        s.closeVisualizer();
      } else if (s.fullscreenPlayer) {
        s.closeFullscreenPlayer();
      } else if (s.lyricsOpen) {
        s.toggleLyrics();
      } else if (s.queueOpen) {
        s.toggleQueue();
      } else if (s.selectionMode) {
        s.exitSelection();
      } else if (s.navHistory.length > 0) {
        s.back();
      } else if (s.view.view !== "home") {
        // Return to home without pushing the current view onto navHistory.
        usePlayer.setState({ view: { view: "home" }, fullscreenPlayer: false });
      } else {
        return; // nothing to pop — let the back gesture leave the app
      }
      armSentinel();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Re-arm the sentinel whenever any overlay, non-home view, or in-app history
  // exists but the browser buffer was spent (e.g. a Back pressed at root
  // consumed it, then the user navigated or opened an overlay).
  const navDepth = usePlayer((s) => s.navHistory.length);
  const fullscreen = usePlayer((s) => s.fullscreenPlayer);
  const commandOpen = usePlayer((s) => s.commandOpen);
  const queueOpen = usePlayer((s) => s.queueOpen);
  const contextMenuOpen = usePlayer((s) => s.contextMenu.open);
  const helpOpen = usePlayer((s) => s.helpOpen);
  const selectionMode = usePlayer((s) => s.selectionMode);
  const remoteLyricsOpen = useSync((s) => s.remoteLyricsOpen);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasBackTarget =
      navDepth > 0 ||
      view.view !== "home" ||
      fullscreen ||
      commandOpen ||
      lyricsOpen ||
      queueOpen ||
      visualizerOpen ||
      contextMenuOpen ||
      helpOpen ||
      selectionMode ||
      remoteLyricsOpen;
    if (hasBackTarget && !(window.history.state as { auralis?: boolean } | null)?.auralis) {
      window.history.pushState({ auralis: true }, "");
    }
  }, [navDepth, view.view, fullscreen, commandOpen, lyricsOpen, queueOpen, visualizerOpen, contextMenuOpen, helpOpen, selectionMode, remoteLyricsOpen]);

  // Desktop (Electron) OS media keys → transport controls.
  useEffect(() => {
    const desktop = (window as unknown as { auralisDesktop?: { onMediaKey: (cb: (a: string) => void) => () => void } }).auralisDesktop;
    if (!desktop) return;
    return desktop.onMediaKey((action) => {
      if (action === "playpause") togglePlay();
      else if (action === "next") playNext();
      else if (action === "prev") playPrev();
    });
  }, [togglePlay, playNext, playPrev]);

  // OS media controls (lock screen / notification). On the web and Electron this
  // drives navigator.mediaSession; inside the Android WebView it routes through a
  // native plugin (the WebView's own media session is often not promoted to a
  // system notification on MIUI/Xiaomi). The branch lives in nativeMedia.ts.
  useEffect(() => {
    if (!mediaSupported()) return;
    if (!currentTrack) {
      setMediaMetadata(null);
      // Also drop the action handlers: without this, an OS "play" after the queue
      // empties would still hit the stale handler and set isPlaying:true with no
      // track loaded — UI and OS state showing "playing" with nothing to play.
      clearMediaHandlers();
      return;
    }
    const artistName = currentTrack.artist ?? currentTrack.artists?.map((a) => a.name).join(", ") ?? "";
    // Sized thumbnail (not the full-res cover): car head-units fetch the OS media
    // artwork over Bluetooth AVRCP cover-art, which drops oversized images — a 512px
    // variant is what makes the cover appear on the dashboard (BMW iDrive & co.).
    const art = api.assetUrl(currentTrack.image, 512);
    setMediaMetadata({
      title: currentTrack.title,
      artist: artistName,
      album: currentTrack.album ?? "",
      // Declare several sizes off the one source so Android/iOS pick an
      // appropriate resolution for the notification, lock screen and Dynamic Island.
      artwork: art
        ? [
            { src: art, sizes: "96x96", type: "image/jpeg" },
            { src: art, sizes: "256x256", type: "image/jpeg" },
            { src: art, sizes: "512x512", type: "image/jpeg" },
          ]
        : [],
    });
    // Explicit play/pause (not toggle) so the notification button always matches
    // its label, plus a Stop action that halts playback and rewinds to the start.
    setMediaHandlers({
      play: () => usePlayer.setState({ isPlaying: true }),
      pause: () => usePlayer.setState({ isPlaying: false }),
      previoustrack: () => playPrev(),
      nexttrack: () => playNext(),
      seekto: (t) => seek(t),
      // Relative scrub from the lock screen / wired-headset seek buttons.
      seekbackward: (offset) => seekRelative(-offset),
      seekforward: (offset) => seekRelative(offset),
      stop: () => { usePlayer.setState({ isPlaying: false }); seek(0); },
    });
  }, [currentTrack, togglePlay, playNext, playPrev, seek, seekRelative]);

  // Reflect transport state to the OS media controls.
  useEffect(() => {
    if (!mediaSupported()) return;
    setMediaPlaybackState(isPlaying ? "playing" : "paused");
  }, [isPlaying]);

  // Screen Wake Lock: with the fullscreen player or the visualizer open during
  // playback the screen IS the product (karaoke lyrics / visualizer) — keep it
  // awake instead of letting the OS dim it mid-song. Fully guarded: feature-
  // detected via "wakeLock" in navigator, failures swallowed (denied permission,
  // insecure context), and because browsers auto-release the lock when the tab
  // is hidden we re-acquire on visibilitychange while the surface is still up.
  useEffect(() => {
    type SentinelLike = {
      release: () => Promise<void>;
      addEventListener: (type: "release", listener: () => void) => void;
      removeEventListener: (type: "release", listener: () => void) => void;
    };
    type WakeLockNavigator = { wakeLock?: { request: (type: "screen") => Promise<SentinelLike> } };
    let sentinel: SentinelLike | null = null;
    let disposed = false;
    // The OS can revoke the lock on its own (battery saver, tab hidden); drop
    // the stale handle so a later dependency change / visibility return
    // re-acquires instead of thinking a lock is still held.
    const onSentinelRelease = () => { sentinel = null; };

    const wanted = () => {
      const s = usePlayer.getState();
      return s.isPlaying && (s.fullscreenPlayer || s.visualizerOpen);
    };

    const release = () => {
      const current = sentinel;
      sentinel = null;
      current?.removeEventListener("release", onSentinelRelease);
      // release() rejects when the sentinel was already released — expected.
      void current?.release().catch(() => {});
    };

    const acquire = async () => {
      if (disposed || sentinel || !wanted()) return;
      if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
      try {
        const lock = await (navigator as unknown as WakeLockNavigator).wakeLock?.request("screen");
        if (!lock) return;
        // Unmounted while the request was in flight — undo immediately.
        if (disposed) { void lock.release().catch(() => {}); return; }
        lock.addEventListener("release", onSentinelRelease);
        sentinel = lock;
      } catch {
        /* Denied or unsupported — the screen simply sleeps as it did before. */
      }
    };

    if (wanted()) void acquire();
    else release();

    // Re-acquire when the tab becomes visible again if the karaoke/visualizer
    // surface is still open and playing (the browser dropped it while hidden).
    const onVisibility = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      release();
    };
  }, [fullscreenPlayer, visualizerOpen, isPlaying]);

  // Reset lyric UI on track change; auto-resolve when the lyrics pane is open.
  useEffect(() => {
    usePlayer.setState({ lyricsStatus: "idle", lyricsPlain: null });
    if (lyricsOpen && currentTrack && !currentTrack.lyrics?.length) void fetchLyrics(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.trackhash]);


  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const trackSrc = currentTrack?.filepath ? api.streamUrl(currentTrack.filepath) : null;
    if (!trackSrc || !currentTrack) {
      playGenRef.current += 1;
      audio.pause();
      audio.removeAttribute("src");
      audio.dataset.trackhash = "";
      audio.dataset.playGen = String(playGenRef.current);
      return;
    }

    if (audio.dataset.trackhash !== currentTrack.trackhash) {
      playGenRef.current += 1;
      audio.dataset.trackhash = currentTrack.trackhash;
      audio.dataset.playGen = String(playGenRef.current);
      audio.src = trackSrc;
    }

    if (isPlaying) {
      // Build the Web Audio graph (analyser + normalization gain) on the first
      // real play — a user gesture, so the context can resume. No-ops thereafter.
      ensureAudioGraph(audio);
      resumeAudioGraph();
      // Rapid track switches abort the previous play() — that rejection is
      // expected, not a real failure, so don't toast on AbortError or stale
      // rejections from a track the user has already switched away from.
      const expectedHash = currentTrack.trackhash;
      const expectedGen = playGenRef.current;
      const failPlay = (err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const cur = usePlayer.getState();
        if (playGenRef.current !== expectedGen || cur.currentTrack?.trackhash !== expectedHash || !cur.isPlaying) return;
        console.warn("[Auralis] audio.play() rejected:", err);
        usePlayer.setState({ isPlaying: false });
        notify(translate(cur.locale, "toast.audioUnavailable"), { tone: "error" });
      };
      audio.play().catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (playGenRef.current !== expectedGen || usePlayer.getState().currentTrack?.trackhash !== expectedHash) return;
        // If the browser rejected before metadata/stream buffered (and not autoplay-blocked),
        // wait once for canplay instead of immediately failing on slow/cold streams.
        if ((!(err instanceof DOMException) || err.name !== "NotAllowedError") && audio.readyState < 2) {
          let settled = false;
          const cleanup = () => {
            audio.removeEventListener("canplay", onCanPlay);
            clearTimeout(timer);
          };
          const onCanPlay = () => {
            if (settled) return;
            settled = true;
            cleanup();
            if (playGenRef.current !== expectedGen || usePlayer.getState().currentTrack?.trackhash !== expectedHash || !usePlayer.getState().isPlaying) return;
            audio.play().catch(failPlay);
          };
          const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            failPlay(err);
          }, 4000);
          audio.addEventListener("canplay", onCanPlay, { once: true });
          return;
        }
        failPlay(err);
      });
    } else {
      audio.pause();
    }
  }, [currentTrack, isPlaying, notify]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted]);

  // Volume normalization: drive the Web Audio gain node from the current track's
  // ReplayGain (per-track), or the album's average gain (per-album), or unity (off).
  // No-ops until the graph is built (gain is remembered and applied at build time).
  useEffect(() => {
    // Resolve the normalization multiplier for the current track…
    let mult = 1;
    if (normalization !== "off" && currentTrack) {
      let db = typeof currentTrack.gain === "number" ? currentTrack.gain : undefined;
      if (normalization === "album" && currentTrack.albumhash) {
        const albumGains = useLibraryStore
          .getState()
          .tracks.filter((t) => t.albumhash === currentTrack.albumhash && typeof t.gain === "number")
          .map((t) => t.gain as number);
        if (albumGains.length) db = albumGains.reduce((s, g) => s + g, 0) / albumGains.length;
      }
      mult = typeof db === "number" ? dbToGain(db) : 1;
    }
    // …then apply it: fade IN on a genuine track change when crossfade is on (smooth
    // entry, no hard start), else set instantly (a mid-track normalization change
    // mustn't dip to silence).
    const isNewTrack = (currentTrack?.trackhash ?? null) !== lastFadedTrack.current;
    if (crossfade > 0 && currentTrack && isNewTrack) fadeInGain(mult, Math.min(crossfade, 2));
    else setGraphGain(mult);
    lastFadedTrack.current = currentTrack?.trackhash ?? null;
  }, [currentTrack, normalization, crossfade]);

  // Bind the <audio> element so the player store can seek it directly.
  useEffect(() => {
    bindAudio(audioRef.current);
    return () => bindAudio(null);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let lastPositionPush = 0;
    // Scrobble gate: only count a play once the user has *actually listened* to
    // min(30s, 50% of the track). We sum small forward deltas (ignoring seeks — a
    // jump >2s isn't listening) so skip-spam no longer inflates counts/recents.
    let accumHash = "";
    let accumDuration = 0;
    let listened = 0;
    let lastClock = 0;
    let scrobbledHash = "";
    // The hash of a track that ENDED naturally (incl. via a seek to the end), so the
    // next track-change isn't mistaken for a skip.
    let endedHash = "";
    // Counts back-to-back media errors (dead/moved files) so a skip-on-error can't
    // spin forever on a wholly broken library. Reset the moment a track plays.
    let consecutiveErrors = 0;
    const onTimeUpdate = () => {
      usePlayhead.getState().setPosition(audio.currentTime);

      const ct = usePlayer.getState().currentTrack;
      if (ct) {
        const cur = audio.currentTime;
        if (ct.trackhash !== accumHash) {
          // Outgoing-track accounting: leaving a track before it was scrobbled — and
          // that DIDN'T end naturally and isn't an exempt move (previous / resumed
          // session) — is a SKIP, a negative taste signal scaled by how little was
          // heard. The >=1s guard ignores rapid re-selections and dead files (which
          // never really started), so they don't poison the profile. The exempt check
          // is consumed on every change (one-shot), regardless of the other guards.
          const exempt = accumHash ? consumeSkipExempt(accumHash) : false;
          if (accumHash && !exempt && accumHash !== scrobbledHash && accumHash !== endedHash && listened >= 1) {
            const ratio = accumDuration > 0 ? Math.min(1, listened / accumDuration) : 0;
            usePlayer.getState().recordSkip(accumHash, Math.round(listened * 1000), ratio);
          }
          accumHash = ct.trackhash;
          // Trust the element's duration only once it has actually loaded THIS track
          // (the src swap is async — a stray timeupdate can still report the previous
          // track's duration); otherwise fall back to the store track's own duration.
          accumDuration = audio.dataset.trackhash === ct.trackhash && audio.duration && Number.isFinite(audio.duration)
            ? audio.duration
            : ct.duration || 0;
          listened = 0;
          lastClock = cur;
        } else {
          const dt = cur - lastClock;
          if (dt > 0 && dt < 2) { listened += dt; consecutiveErrors = 0; }
          lastClock = cur;
          // Reconcile to the real duration once this track's own metadata has loaded.
          if (audio.dataset.trackhash === ct.trackhash && audio.duration && Number.isFinite(audio.duration)) accumDuration = audio.duration;
        }
        if (scrobbledHash !== ct.trackhash) {
          const dur = audio.duration && Number.isFinite(audio.duration) ? audio.duration : ct.duration || 0;
          const threshold = dur > 0 ? Math.min(30, dur * 0.5) : 30;
          if (listened >= threshold) {
            scrobbledHash = ct.trackhash;
            usePlayer.getState().scrobble(ct.trackhash);
            // Refresh the streak/recap once the listen actually counts.
            void useStats.getState().fetchStats();
          }
        }
      }
      // Feed the OS media controls a position so the notification / lock screen /
      // Dynamic Island show a live progress bar (Spotify-style) and can scrub.
      // Throttled to ~1 Hz: on Android this crosses a JS→native bridge each call,
      // and timeupdate fires ~4×/s — the notification bar doesn't need finer.
      if (mediaSupported() && audio.duration && Number.isFinite(audio.duration)) {
        const now = performance.now();
        if (now - lastPositionPush >= 1000) {
          lastPositionPush = now;
          setMediaPositionState({
            duration: audio.duration,
            position: Math.min(audio.currentTime, audio.duration),
            playbackRate: audio.playbackRate || 1,
          });
        }
      }
    };
    const onDurationChange = () => {
      if (audio.duration && Number.isFinite(audio.duration)) {
        usePlayhead.getState().setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      const state = usePlayer.getState();
      // "Stop at end of track" sleep mode wins over repeat-one and queue advance.
      if (state.sleepTimer.active && state.sleepTimer.endOfTrack) {
        usePlayer.setState({ isPlaying: false, sleepTimer: { active: false, endsAt: null, minutes: 0 } });
        state.notify(translate(state.locale, "toast.sleepDone"));
        return;
      }
      // Repeat-one, OR repeat-all on a single-track queue: restart the element in
      // place. Routing the latter through playNext() would re-select the very same
      // track object — its ref and isPlaying are unchanged, so the audio effect
      // wouldn't re-fire and playback would simply stop at the end.
      if (state.repeat === "one" || (state.repeat === "all" && state.shuffledQueue.length <= 1)) {
        audio.currentTime = 0;
        usePlayhead.getState().setPosition(0);
        // Reset the scrobble gate so each repeat counts as its own listen.
        accumHash = "";
        accumDuration = 0;
        listened = 0;
        scrobbledHash = "";
        usePlayer.setState({ isPlaying: true });
        audio.play().catch(() => {
          // A failed restart must not leave the UI claiming "playing" — flip the
          // store back, same as the main play() rejection path above.
          usePlayer.setState({ isPlaying: false });
          state.notify(translate(state.locale, "toast.audioUnavailable"), { tone: "error" });
        });
        return;
      }
      // Natural completion — mark it so the upcoming track-change isn't a "skip".
      endedHash = accumHash;
      state.playNext();
    };
    let errorSkipTimer: ReturnType<typeof setTimeout> | null = null;
    const onError = () => {
      // Clearing src on teardown and aborted loads fire a synthetic error — only
      // act on a genuine media failure on a real source.
      if (!audio.getAttribute("src")) return;
      if (audio.error && audio.error.code === audio.error.MEDIA_ERR_ABORTED) return;
      const state = usePlayer.getState();
      if (!state.isPlaying || !state.currentTrack) return;
      if (audio.dataset.trackhash !== state.currentTrack.trackhash) return;
      const erroredHash = state.currentTrack.trackhash;
      const erroredGen = audio.dataset.playGen;
      if (errorSkipTimer) clearTimeout(errorSkipTimer);
      // Debounce slightly so a rapid track switch that aborts an in-flight load
      // does not cascade into skipping subsequent tracks.
      errorSkipTimer = setTimeout(() => {
        errorSkipTimer = null;
        const curState = usePlayer.getState();
        if (!curState.isPlaying || curState.currentTrack?.trackhash !== erroredHash) return;
        if (audio.dataset.playGen !== erroredGen) return;
        consecutiveErrors += 1;
        if (consecutiveErrors === 1) curState.notify(translate(curState.locale, "toast.trackUnreadable"), { tone: "error" });
        if (consecutiveErrors >= Math.max(3, curState.shuffledQueue.length)) {
          usePlayer.setState({ isPlaying: false });
          curState.notify(translate(curState.locale, "toast.playbackImpossible"), { tone: "error" });
          return;
        }
        endedHash = erroredHash;
        curState.playNext();
      }, 150);
    };

    // Background-suspend recovery: a mobile WebView (esp. MIUI/HyperOS) can freeze
    // while backgrounded — the OS pauses the <audio> element and may swallow the
    // "ended" event so the queue never advances. When we come back to the
    // foreground, reconcile: if the track finished while we were away, advance;
    // otherwise resume if our intent is still "playing" but the element got paused.
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const state = usePlayer.getState();
      if (!state.currentTrack || !state.isPlaying) return;
      if (audio.ended) {
        onEnded();
      } else if (audio.paused) {
        audio.play().catch(() => usePlayer.setState({ isPlaying: false }));
      }
    };

    // Session resume: when a restored track's metadata loads, seek to the saved
    // position once (best-effort — a miss just starts from 0). Only ever set after
    // restoreLastSession(), so normal track changes pass through untouched.
    const onLoadedMeta = () => {
      // Only seek when the resume position was armed for THIS exact track (guards
      // against a restored track that 404s leaking its seek onto the next track).
      const seekTo = consumeResumeSeek(usePlayer.getState().currentTrack?.trackhash);
      if (seekTo != null && audio.duration && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(seekTo, Math.max(0, audio.duration - 0.25));
        usePlayhead.getState().setPosition(audio.currentTime);
      }
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("durationchange", onDurationChange);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    audio.addEventListener("loadedmetadata", onLoadedMeta);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (errorSkipTimer) clearTimeout(errorSkipTimer);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("durationchange", onDurationChange);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.removeEventListener("loadedmetadata", onLoadedMeta);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!sleepTimer.active || !sleepTimer.endsAt) return;
    const timeout = window.setTimeout(() => {
      const state = usePlayer.getState();
      if (!state.sleepTimer.active || !state.sleepTimer.endsAt || Date.now() < state.sleepTimer.endsAt) return;
      audioRef.current?.pause();
      usePlayer.setState({ isPlaying: false, sleepTimer: { active: false, endsAt: null, minutes: 0 } });
      state.notify(translate(state.locale, "toast.sleepDone"));
    }, Math.max(0, sleepTimer.endsAt - Date.now()));

    return () => window.clearTimeout(timeout);
  }, [sleepTimer.active, sleepTimer.endsAt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen(!usePlayer.getState().commandOpen);
        return;
      }

      if (typing) return;

      // Space/Enter on a focused button, link or slider is already handled by that
      // control — don't also fire the global transport shortcut (double-activation,
      // e.g. tabbing to a card then pressing Space would both open it and play/pause).
      if ((e.key === " " || e.key === "Enter") && target.closest("button, a, [role='button'], [role='slider']")) {
        return;
      }

      switch (e.key) {
        case " ":
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowRight":
          e.preventDefault();
          // seekRelative already writes the bound <audio> element's currentTime;
          // writing it again here double-applied the offset (~10s jumps).
          if (e.shiftKey) playNext();
          else seekRelative(5);
          break;
        case "ArrowLeft":
          e.preventDefault();
          if (e.shiftKey) playPrev();
          else seekRelative(-5);
          break;
        case "ArrowUp":
        case "ArrowDown":
          // Volume only when a transport control owns the focus; anywhere else
          // the arrows belong to list scrolling — the global preventDefault here
          // used to make every view unscrollable by keyboard.
          if (!target.closest('[role="slider"], button, a, input, select, textarea')) return;
          e.preventDefault();
          setVolume(
            e.key === "ArrowUp"
              ? Math.min(1, usePlayer.getState().volume + 0.05)
              : Math.max(0, usePlayer.getState().volume - 0.05),
          );
          break;
        case "m":
        case "M":
          toggleMute();
          break;
        case "s":
        case "S":
          toggleShuffle();
          break;
        case "r":
        case "R":
          cycleRepeat();
          break;
        case "l":
        case "L": {
          // Like / unlike the current track (read via getState so this listener
          // doesn't re-bind on every track change).
          const liked = usePlayer.getState().currentTrack;
          if (liked) usePlayer.getState().toggleFavorite(liked.trackhash);
          break;
        }
        case "q":
        case "Q":
          usePlayer.getState().toggleQueue();
          break;
        case "Escape":
          // Surfaces with their own Escape handling win (the visualizer already
          // stops propagation); without this, closing a track menu from the
          // fullscreen player also collapsed the player underneath.
          if (usePlayer.getState().contextMenu.open || usePlayer.getState().commandOpen || usePlayer.getState().helpOpen) break;
          if (usePlayer.getState().fullscreenPlayer) toggleFullscreenPlayer();
          break;
        case "f":
        case "F":
          if (usePlayer.getState().currentTrack) toggleFullscreenPlayer();
          break;
        case "v":
        case "V":
          if (usePlayer.getState().currentTrack) toggleVisualizer();
          break;
        case "/":
          e.preventDefault();
          setCommandOpen(true);
          break;
        case "?":
          e.preventDefault();
          setHelpOpen(!usePlayer.getState().helpOpen);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // Actions are stable store refs; transient values (currentTrack, fullscreenPlayer,
    // commandOpen, helpOpen) are read live via getState() inside the handler so this
    // listener binds ONCE instead of re-binding on every track change.
  }, [togglePlay, playNext, playPrev, seekRelative, setVolume, toggleMute, toggleShuffle, cycleRepeat, toggleFullscreenPlayer, setCommandOpen, setHelpOpen, toggleVisualizer]);

  // Memoise the active view element on the navigation target alone. The shell
  // re-renders on every play/pause, volume tick and mute (it subscribes to those),
  // and an inline renderView() would hand React a fresh element each time, forcing
  // the whole active view + its list to reconcile on transport changes. Keyed on
  // view.view/view.id, the element ref stays stable across those churns, so the
  // view subtree only re-renders when navigation changes or its own store slices do.
  const viewEl = useMemo(() => {
    switch (view.view) {
      case "home":
        return <HomeView />;
      case "explore":
        return <BrowseView />;
      case "radio":
        return <RadioView />;
      case "search":
        return <SearchView />;
      case "library":
        return <LibraryView />;
      case "favorites":
        return <FavoritesView />;
      case "recents":
        return <RecentsView />;
      case "folders":
        return <FoldersView />;
      case "insights":
        return <InsightsView />;
      case "album":
        return <AlbumDetail albumhash={view.id || ""} />;
      case "artist":
        return <ArtistDetail artisthash={view.id || ""} />;
      case "playlist":
        return <PlaylistDetail id={view.id || ""} />;
      case "settings":
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  }, [view.view, view.id]);

  // Clear the swipe direction AFTER the slide-in animation window so a plain
  // navigation right after a swipe still gets the correct animation, and the
  // next ordinary navigation falls back to the standard push.
  useEffect(() => {
    if (!tabSwipeDir) return;
    const id = window.setTimeout(() => setTabSwipeDir(null), 350);
    return () => window.clearTimeout(id);
  }, [tabSwipeDir, view.view, view.id]);

  return (
    <>
      <div className="app-chrome relative z-[1] flex h-[100dvh] w-screen flex-col overflow-hidden bg-background text-foreground" suppressHydrationWarning>
      {/* Keyboard skip-link: first tab stop jumps straight to the main content,
          past the title bar / sidebar (WCAG 2.4.1 bypass blocks). */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[200] focus:rounded-md focus:bg-[var(--panel-2)] focus:px-4 focus:py-2 focus:text-[13px] focus:font-bold focus:text-foreground focus:outline focus:outline-2 focus:outline-[var(--focus-ring)]"
      >
        {t("shell.skipToContent")}
      </a>
      <audio ref={audioRef} preload="metadata" />

      {/* Announce track changes to screen readers */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {currentTrack ? t("shell.nowPlaying", undefined, { title: trackTitle(currentTrack), artist: trackArtist(currentTrack) }) : ""}
      </div>

      {/* Desktop top bar. Hosts the OS window drag region + min/max/close controls
          (the Electron window is frameless, so without this it can't be moved or
          closed), plus the global search field and back navigation. */}
      <div className="hidden md:block shrink-0">
        <TitleBar />
      </div>

      <MobileHeader />

      <div className="flex min-h-0 flex-1 md:gap-2 md:px-2 md:pt-2 pb-2 md:pb-0">
        <div className="hidden shrink-0 md:flex flex-col gap-2 w-[280px] lg:w-[320px] max-w-[420px] min-h-0">
          <Sidebar />
        </div>
        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          aria-label={t("shell.mainContent")}
          className={cn(
            "app-stage relative min-h-0 flex-1 overflow-y-auto scroll-auralis md:rounded-lg outline-none",
            // Clear the fixed mobile dock (tab bar, plus the mini-player when active).
            currentTrack
              ? "pb-[calc(var(--miniplayer-h)+var(--tabbar-h)+var(--safe-bottom))] md:pb-0"
              : "pb-[calc(var(--tabbar-h)+var(--safe-bottom))] md:pb-0",
          )}
        >
          <div className="hidden md:block">
            <StickyViewHeader scrollRef={mainRef} />
          </div>
          {/* A render crash inside any view (a malformed track, a virtualised row
              throwing) is isolated here so the player bar, sidebar and right panel
              keep working — the user gets a "Réessayer" fallback instead of a white
              screen + forced reload. resetKey clears the error on navigation. */}
          <ErrorBoundary area={t("error.area")} resetKey={`${view.view}-${view.id ?? ""}`}>
            <div
              key={`${view.view}-${view.id ?? ""}`}
              className={cn(
                "relative h-full",
                tabSwipeDir === "next" ? "am-tab-next" : tabSwipeDir === "prev" ? "am-tab-prev" : "am-push-enter",
              )}
            >
              {viewEl}
            </div>
          </ErrorBoundary>
        </main>
        <ErrorBoundary area={t("shell.errorPanel")} compact>
          <NowPlayingPanel />
        </ErrorBoundary>
      </div>

      <div className="app-playerbar-slot hidden md:block h-[90px] w-full">
        <PlayerBar />
      </div>

      <MobileDock />
      <SelectionBar />
      <SyncManager />

      {fullscreenPlayer && (
        <ErrorBoundary area={t("shell.errorFullscreen")} compact>
          <FullscreenPlayer />
        </ErrorBoundary>
      )}
      {visualizerOpen && <VisualizerOverlay />}
      {/* Remote-lyrics overlay (phone drives the PC): shown only when the user
          opened it from the Connect remote controls while controlling a device. */}
      <RemoteLyricsOverlay />
      <CommandPalette />
      <ContextMenuHost />
      <ToastHost />
      <KeyboardHelp />
      <DonateModal />
      </div>
    </>
  );
}

export default function Home() {
  return (
    <AuthGate>
      <AuralisShell />
    </AuthGate>
  );
}

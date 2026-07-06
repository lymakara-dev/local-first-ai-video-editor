import type { HelpGuide } from '@lfve/ui';

export type FeatureKey =
  | 'media'
  | 'scenes'
  | 'chapters'
  | 'highlights'
  | 'metadata'
  | 'transcript'
  | 'captions'
  | 'silence'
  | 'logo'
  | 'export'
  | 'preview';

export interface FeatureHelp {
  tip: string;
  guide: HelpGuide;
}

export const featureHelp: Record<FeatureKey, FeatureHelp> = {
  media: {
    tip: 'Import and manage source video/audio; drag clips onto the timeline.',
    guide: {
      title: 'Media Library',
      steps: [
        'Paste an absolute file path in the import box and press Enter to add an asset.',
        'Drag an asset onto a timeline track to place a clip.',
        'Use the row buttons to transcribe (CC) or scan for silence directly.',
      ],
      scenarios: [
        { name: 'Add footage', how: 'Paste the file’s absolute path and press Enter.' },
        {
          name: 'Analyze once, reuse everywhere',
          how: 'Run CC or Silence on the asset — results attach to every clip of that footage.',
        },
      ],
      note: 'Files stay on disk; LFVE references them by path (local-first).',
    },
  },
  scenes: {
    tip: 'Auto-detect hard cuts and scene boundaries in an asset.',
    guide: {
      title: 'Scene detection',
      steps: [
        'Select the asset and click Detect to run scene detection.',
        'Boundaries appear as markers with thumbnails on the ruler.',
        'Use “Split scene at playhead” to cut the clip at the current time.',
      ],
      scenarios: [
        {
          name: 'Chapter a long video',
          how: 'Detect scenes, then generate chapters — they seed from scene boundaries.',
        },
        { name: 'Trim to one shot', how: 'Detect, move the playhead to a boundary, and split.' },
      ],
      note: 'Detection reads the video, so give it a moment on long files.',
    },
  },
  chapters: {
    tip: 'Generate chapter markers from scenes and transcript pauses.',
    guide: {
      title: 'Chapters',
      steps: [
        'Click Generate to create chapters from scene cuts and speech pauses.',
        'Click a chapter title to edit it; add one at the playhead with “+ Add chapter”.',
        'Export the chapter list from the chapters menu.',
      ],
      scenarios: [
        { name: 'YouTube chapters', how: 'Generate, tidy the titles, then export the list.' },
        { name: 'Manual chapter', how: 'Move the playhead and click “+ Add chapter at playhead”.' },
      ],
      note: 'Better results after running CC and scene detection first.',
    },
  },
  highlights: {
    tip: 'Find likely highlight moments from loudness, cuts and speech.',
    guide: {
      title: 'Highlights',
      steps: [
        'Click Detect to score the timeline for highlight-worthy moments.',
        'Toggle the highlight overlay to see the ranked ranges on the timeline.',
        'Jump to a highlight and trim a short clip around it.',
      ],
      scenarios: [
        {
          name: 'Make a shorts reel',
          how: 'Detect highlights, then trim clips around the top-ranked ranges.',
        },
        {
          name: 'Skim a long recording',
          how: 'Detect, then use the overlay to spot the active parts.',
        },
      ],
      note: 'Uses audio loudness and cuts; works best with clear speech.',
    },
  },
  metadata: {
    tip: 'Generate a title, description and keywords from the transcript.',
    guide: {
      title: 'Metadata',
      steps: [
        'Transcribe the asset first (CC), then click Generate.',
        'Click any field to edit it inline.',
        'Copy the title, description or keywords into your upload.',
      ],
      scenarios: [
        { name: 'Draft a description', how: 'Run CC, Generate, then tweak the wording.' },
        { name: 'Get tags/keywords', how: 'Generate and copy the keyword list.' },
      ],
      note: 'Requires a transcript — run CC first.',
    },
  },
  transcript: {
    tip: 'On-device speech-to-text (Whisper) — the basis for captions and metadata.',
    guide: {
      title: 'Transcript & captions',
      steps: [
        'Select an asset and click CC to transcribe on-device.',
        'Words and segments appear here; click a timestamp to seek.',
        'Use Find & replace to fix mis-hears; “✨ Pop captions” to build punchy captions.',
      ],
      scenarios: [
        { name: 'Burn-in captions', how: 'CC, then export — subtitle clips render on the video.' },
        {
          name: 'Punchy social captions',
          how: 'CC, then click “✨ Pop captions” to rebuild the track as 2–3 word pops.',
        },
        { name: 'Fix a wrong word', how: 'Edit the segment inline, or use Find & replace.' },
      ],
      note: 'First CC downloads the Whisper model.',
    },
  },
  captions: {
    tip: 'Style a subtitle clip — preset, animation, position and colors.',
    guide: {
      title: 'Caption style',
      steps: [
        'Select a subtitle clip on the timeline to open its style here.',
        'Pick a preset (default, bold-pop, karaoke, minimal, banner) or tweak fields.',
        'Choose an animation (fade, pop, karaoke…) — it renders in the export.',
      ],
      scenarios: [
        {
          name: 'Big bold TikTok captions',
          how: 'Select the clip and choose the bold-pop preset.',
        },
        {
          name: 'Karaoke word highlight',
          how: 'Pick the karaoke preset/animation on a subtitle clip.',
        },
      ],
      note: 'Applies per clip; pop and karaoke render in the exported MP4.',
    },
  },
  silence: {
    tip: 'Detect and remove silent gaps to tighten pacing.',
    guide: {
      title: 'Silence removal',
      steps: [
        'Open “Detect silence” on an asset and adjust the threshold and padding.',
        'Preview the detected silent ranges.',
        'Apply to ripple-remove the gaps in one undoable edit.',
      ],
      scenarios: [
        { name: 'Remove dead air', how: 'Detect, then apply to ripple-delete the silent ranges.' },
        {
          name: 'Keep a breath of padding',
          how: 'Increase the padding so cuts aren’t too tight.',
        },
      ],
      note: 'Applied edits are undoable with Ctrl+Z.',
    },
  },
  logo: {
    tip: 'Cover burned-in logos/watermarks with delogo or blur at export.',
    guide: {
      title: 'Logo / watermark removal',
      steps: [
        'Move the playhead over a video clip, then click “Mark logo” to drop a region.',
        'Drag and resize the box over the logo in the preview.',
        'Pick delogo or blur; it applies to every clip of that footage on export.',
      ],
      scenarios: [
        { name: 'Remove a channel bug', how: 'Mark logo, cover it, choose delogo.' },
        { name: 'Hide a face or plate', how: 'Mark a region and choose blur.' },
      ],
      note: 'Needs a video clip with known dimensions at the playhead.',
    },
  },
  export: {
    tip: 'Render the timeline to MP4 with captions burned in.',
    guide: {
      title: 'Export',
      steps: [
        'Click Export and choose a social preset (aspect + resolution).',
        'Pick Fill (center-crop) or Fit (letterbox) and a save location.',
        'Start the export; watch live progress — it’s cancellable and retryable.',
      ],
      scenarios: [
        { name: 'TikTok / Reels', how: 'Choose 9:16, 1080p, Fill.' },
        { name: 'YouTube', how: 'Choose 16:9 at 1080p or 4K.' },
        {
          name: 'Re-export after edits',
          how: 'Just export again — settings are remembered per project.',
        },
      ],
      note: 'Captions and logo removal are baked into the output.',
    },
  },
  preview: {
    tip: 'Play the composited timeline with styled captions.',
    guide: {
      title: 'Preview player',
      steps: [
        'Press Space or Play to preview from the playhead.',
        'Scrub the ruler to inspect a caption’s animation.',
        'What you see here is what the export renders.',
      ],
      scenarios: [
        { name: 'Check caption timing', how: 'Scrub to a caption and watch its pop or fade.' },
        {
          name: 'Preview an aspect crop',
          how: 'The preview reflects the composited frame before you export.',
        },
      ],
      note: 'Preview mirrors the export pipeline.',
    },
  },
};

export const controlTips: Record<string, string> = {
  undo: 'Undo the last edit (Ctrl+Z).',
  redo: 'Redo the last undone edit (Ctrl+Shift+Z).',
  snapping: 'Snap clip edges to markers and other clips while dragging.',
  silenceOverlays: 'Show or hide detected silent ranges on the timeline.',
  highlightOverlays: 'Show or hide detected highlight ranges on the timeline.',
  play: 'Play or pause the preview (Space).',
  toggleLeft: 'Show or hide the left panel column.',
  toggleRight: 'Show or hide the right panel column.',
  export: 'Render the timeline to an MP4 file.',
  cc: 'Transcribe this asset on-device with Whisper.',
  detectSilence: 'Scan this asset for silent ranges to remove.',
  popCaptions: 'Rebuild subtitles as short 2–3 word pop clips (needs a transcript).',
  markLogo: 'Drop a logo-removal region on the video clip at the playhead.',
};

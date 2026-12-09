'use client';

// Text to speech into an Audio node, on the brand's own ElevenLabs key. The Backend files the
// result in the Library, so the node holds a Library asset like any dropped clip — which is
// what lets a lipSync node downstream send it by asset id instead of by bytes.
import {
  ELEVENLABS_MAX_TTS_CHARS,
  type ElevenLabsSpeechResponse,
  type ElevenLabsVoice,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { elevenLabsApi } from '@/lib/api/elevenlabs.client';
import { ApiError } from '@/lib/api/errors';

export function ElevenLabsSpeechDialog({
  brandId,
  open,
  onOpenChange,
  onSpoken,
}: {
  brandId: string | null | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSpoken: (audio: ElevenLabsSpeechResponse['audio'], text: string) => void;
}) {
  const translateUi = useUiTranslations('studio');
  const [voices, setVoices] = useState<ElevenLabsVoice[] | null>(null);
  const [voiceId, setVoiceId] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !brandId || voices) return;
    elevenLabsApi
      .voices(brandId)
      .then((list) => {
        setVoices(list);
        setVoiceId((current) => current || list[0]?.voiceId || '');
      })
      .catch((error) =>
        setProblem(
          error instanceof ApiError && error.status === 409
            ? translateUi('connect_an_elevenlabs_key_in_s_15daf92d')
            : translateUi('elevenlabs_could_not_speak_thi_c0168d03'),
        ),
      );
  }, [brandId, open, translateUi, voices]);

  const speak = async () => {
    if (!brandId) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await elevenLabsApi.speak({ brandId, voiceId, text: text.trim() });
      onSpoken(result.audio, text.trim());
      onOpenChange(false);
      setText('');
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.status === 409
          ? translateUi('connect_an_elevenlabs_key_in_s_15daf92d')
          : translateUi('elevenlabs_could_not_speak_thi_c0168d03'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="nodrag sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{translateUi('speak_with_elevenlabs_c61ad2ae')}</DialogTitle>
          <DialogDescription>
            {translateUi('type_a_line_and_pick_a_voice_i_bfc5e496')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <select
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            value={voiceId}
            disabled={!voices}
            aria-label={translateUi('voice_87bf2bc0')}
            onChange={(event) => setVoiceId(event.target.value)}
          >
            {voices ? (
              voices.map((voice) => (
                <option key={voice.voiceId} value={voice.voiceId}>
                  {voice.name}
                </option>
              ))
            ) : (
              <option value="">{translateUi('loading_voices_cb5620ab')}</option>
            )}
          </select>
          <Textarea
            value={text}
            maxLength={ELEVENLABS_MAX_TTS_CHARS}
            rows={4}
            aria-label={translateUi('line_to_speak_cc815939')}
            placeholder={translateUi('line_to_speak_cc815939')}
            onChange={(event) => setText(event.target.value)}
          />
          {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
        </div>
        <DialogFooter>
          <Button disabled={busy || !voiceId || !text.trim()} onClick={() => void speak()}>
            {translateUi('generate_audio_9446f5ca')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

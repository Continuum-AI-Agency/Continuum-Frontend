'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, isTextUIPart, type UIMessage } from 'ai';
import { Bot, Loader2, Send, Sparkles, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { useCampaignAI } from '../hooks/useCampaignAI';

function getMessageText(message: UIMessage): string {
  return message.parts
    .filter((part) => isTextUIPart(part))
    .map((part) => part.text)
    .join('\n')
    .trim();
}

export const CampaignChat = () => {
  const uiText = useTranslations('scale');
  const commonText = useTranslations('common');
  const { processAIAction } = useCampaignAI();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState('');

  const { messages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({ api: '/api/campaign/chat' }),
    onFinish: ({ message }) => {
      try {
        const actionMatch = getMessageText(message).match(/```json\n([\s\S]*?)\n```/);
        if (actionMatch) {
          const action = JSON.parse(actionMatch[1]);
          if (Array.isArray(action)) {
            action.forEach(processAIAction);
          } else {
            processAIAction(action);
          }
        }
      } catch (e) {
        console.error('Failed to parse AI action', e);
      }
    },
  });

  const isLoading = status === 'submitted' || status === 'streaming';

  const handleInputChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setInput(event.target.value);
  }, []);

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const nextInput = input.trim();
      if (!nextInput || isLoading) return;

      sendMessage({
        role: 'user',
        parts: [{ type: 'text', text: nextInput }],
      });
      setInput('');
    },
    [input, isLoading, sendMessage],
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  return (
    <div className="flex h-full flex-col border-l bg-background shadow-2xl">
      {/* Header */}
      <div className="flex items-center gap-2 p-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Sparkles className="h-4 w-4" />
        </div>
        <div>
          <h2 className="text-sm font-semibold">{uiText('campaign_architect_8381e23')}</h2>
          <p className="text-2xs text-muted-foreground uppercase tracking-wider">
            {uiText('ai_assistant_powered_by_gemini_8e27ea8')}
          </p>
        </div>
      </div>

      <Separator />

      {/* Messages */}
      <ScrollArea className="flex-1 p-4" ref={scrollRef}>
        <div className="space-y-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 text-center opacity-50">
              <Bot className="mb-2 h-10 w-10" />
              <p className="text-sm font-medium">
                {uiText('how_can_i_help_you_build_your_campaign_today_5640a5a')}
              </p>
              <p className="mt-1 text-xs italic">
                {uiText('create_a_sales_campaign_with_3_ad_sets_target_bc440a5')}
              </p>
            </div>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={cn('flex gap-3', m.role === 'user' ? 'flex-row-reverse' : 'flex-row')}
            >
              <div
                className={cn(
                  'flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-md border shadow',
                  m.role === 'user' ? 'bg-background' : 'bg-primary text-primary-foreground',
                )}
              >
                {m.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>
              <div
                className={cn(
                  'max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm',
                  m.role === 'user' ? 'bg-muted' : 'bg-accent',
                )}
              >
                {getMessageText(m)
                  .replace(/```json\n[\s\S]*?\n```/g, '')
                  .trim() || uiText('building_your_campaign_structure_039cfdf')}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
              <div className="rounded-lg bg-accent px-3 py-2 text-sm italic opacity-70">
                {uiText('thinking_b4739a4')}
              </div>
            </div>
          )}
        </div>
      </ScrollArea>

      <Separator />

      {/* Input */}
      <div className="p-4">
        <form onSubmit={handleSubmit} className="relative">
          <Input
            value={input}
            onChange={handleInputChange}
            placeholder={uiText('ask_architect_to_build_something_17634b2')}
            className="pr-10"
            disabled={isLoading}
          />
          <Button
            aria-label={commonText('send_f6f4688')}
            type="submit"
            size="icon"
            variant="ghost"
            className="absolute right-1 top-1 h-8 w-8 text-primary"
            disabled={isLoading || !input.trim()}
          >
            <Send className="h-4 w-4" />
          </Button>
        </form>
        <p className="mt-2 text-2xs text-center text-muted-foreground">
          {uiText('architect_can_create_nodes_suggest_targeting__5d45fed')}
        </p>
      </div>
    </div>
  );
};

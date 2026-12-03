'use client';

// The Recipe's reads and writes over the Backend Recipe routes (LIVE_RECIPE_HTTP_PATHS). Every call
// goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer against the
// contracts schema. A change or undo answers with the module it transformed; that module is folded
// into the Live canvas cache the way a broadcast would be, so the module transforms in place.

import {
  type LiveRecipeChangeResponse,
  type LiveRecipeHistoryResponse,
  type LiveRecipeIngredientKind,
  type LiveRecipeQuestionResponse,
  type LiveRecipeResponse,
  type LiveTemplateResponse,
  type LiveTemplateTargetsResponse,
  liveRecipeChangeResponseSchema,
  liveRecipeHistoryResponseSchema,
  liveRecipeHttpPath,
  liveRecipeQuestionResponseSchema,
  liveRecipeResponseSchema,
  liveTemplateResponseSchema,
  liveTemplateTargetsResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import { foldModulesIntoCache } from '@/lib/live/api';
import { liveQueryKeys } from '@/lib/live/cache';
import type { RecipeLocale } from './copy';

export const recipeQueryKeys = {
  recipe: (brandId: string, moduleId: string) => ['live', brandId, 'recipe', moduleId] as const,
  history: (brandId: string, moduleId: string) =>
    ['live', brandId, 'recipe', moduleId, 'history'] as const,
  targets: (brandId: string) => ['live', brandId, 'template-targets'] as const,
};

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const recipeApi = {
  recipe: (brandId: string, moduleId: string, locale: RecipeLocale) =>
    request<LiveRecipeResponse>({
      path: `${liveRecipeHttpPath('recipe', moduleId)}${query({ brandId, locale })}`,
      schema: liveRecipeResponseSchema,
    }),
  change: (
    brandId: string,
    moduleId: string,
    ingredient: LiveRecipeIngredientKind,
    value: string,
  ) =>
    request<LiveRecipeChangeResponse>({
      path: liveRecipeHttpPath('change', moduleId),
      method: 'POST',
      body: { brandId, ingredient, value },
      schema: liveRecipeChangeResponseSchema,
    }),
  question: (brandId: string, moduleId: string, text: string, locale: RecipeLocale) =>
    request<LiveRecipeQuestionResponse>({
      path: liveRecipeHttpPath('question', moduleId),
      method: 'POST',
      body: { brandId, text, locale },
      schema: liveRecipeQuestionResponseSchema,
    }),
  undo: (brandId: string, moduleId: string) =>
    request<LiveRecipeChangeResponse>({
      path: liveRecipeHttpPath('undo', moduleId),
      method: 'POST',
      body: { brandId },
      schema: liveRecipeChangeResponseSchema,
    }),
  history: (brandId: string, moduleId: string) =>
    request<LiveRecipeHistoryResponse>({
      path: `${liveRecipeHttpPath('history', moduleId)}${query({ brandId })}`,
      schema: liveRecipeHistoryResponseSchema,
    }),
  templateTargets: (brandId: string) =>
    request<LiveTemplateTargetsResponse>({
      path: `${liveRecipeHttpPath('templateTargets')}${query({ brandId })}`,
      schema: liveTemplateTargetsResponseSchema,
    }),
  template: (brandId: string, canvasId: string, targetBrandId: string, name?: string) =>
    request<LiveTemplateResponse>({
      path: liveRecipeHttpPath('template', canvasId),
      method: 'POST',
      body: { brandId, targetBrandId, ...(name ? { name } : {}) },
      schema: liveTemplateResponseSchema,
    }),
};

export function useRecipe(brandId: string, moduleId: string, locale: RecipeLocale, enabled = true) {
  return useQuery({
    queryKey: [...recipeQueryKeys.recipe(brandId, moduleId), locale],
    queryFn: () => recipeApi.recipe(brandId, moduleId, locale),
    select: (response) => response.recipe,
    staleTime: 30_000,
    enabled,
    retry: 1,
  });
}

/** Folds a change's module into the canvas cache and its Recipe into the Recipe cache. */
function useApplyChange(brandId: string) {
  const queryClient = useQueryClient();
  return (response: LiveRecipeChangeResponse) => {
    foldModulesIntoCache(queryClient, brandId, [response.module]);
    for (const [key] of queryClient.getQueriesData({
      queryKey: recipeQueryKeys.recipe(brandId, response.module.id),
    })) {
      queryClient.setQueryData(key, { recipe: response.recipe });
    }
    void queryClient.invalidateQueries({
      queryKey: recipeQueryKeys.history(brandId, response.module.id),
    });
  };
}

export function useRecipeChange(brandId: string, moduleId: string) {
  const apply = useApplyChange(brandId);
  return useMutation({
    mutationFn: (input: { ingredient: LiveRecipeIngredientKind; value: string }) =>
      recipeApi.change(brandId, moduleId, input.ingredient, input.value),
    onSuccess: apply,
  });
}

export function useRecipeQuestion(brandId: string, moduleId: string, locale: RecipeLocale) {
  const apply = useApplyChange(brandId);
  return useMutation({
    mutationFn: (text: string) => recipeApi.question(brandId, moduleId, text, locale),
    onSuccess: (response) => {
      if (response.change) apply(response.change);
    },
  });
}

export function useRecipeUndo(brandId: string, moduleId: string) {
  const apply = useApplyChange(brandId);
  return useMutation({ mutationFn: () => recipeApi.undo(brandId, moduleId), onSuccess: apply });
}

export function useTemplateTargets(brandId: string, enabled: boolean) {
  return useQuery({
    queryKey: recipeQueryKeys.targets(brandId),
    queryFn: () => recipeApi.templateTargets(brandId),
    select: (response) => response.targets,
    enabled,
    retry: 1,
  });
}

export function useCanvasTemplate(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { canvasId: string; targetBrandId: string; name?: string }) =>
      recipeApi.template(brandId, input.canvasId, input.targetBrandId, input.name),
    onSuccess: (response) => {
      void queryClient.invalidateQueries({
        queryKey: liveQueryKeys.canvases(response.canvas.brandId),
      });
    },
  });
}

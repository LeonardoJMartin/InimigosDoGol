const ratingFormat = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatRating(value: number | null | undefined, unavailable = 'Indisponível') {
  return value == null ? unavailable : ratingFormat.format(value);
}

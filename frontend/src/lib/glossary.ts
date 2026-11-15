export const TARGET_GLOSSARY: Record<string, string> = {
  outcome_extinguished: 'How likely the flame is to go out on its own before the fuel is used up.',
  k_mm2_s: 'How fast a burning droplet shrinks. A bigger number means a faster, more intense fire.',
  spread_rate_mm_s: 'How fast the flame front travels across the material.',
  outcome_burned: 'Whether a flame could keep itself going under these conditions.',
}

export const CONCEPTS = {
  coverage: 'Whether NASA actually tested conditions like these. Outside the tested range, the model is guessing.',
  interval: 'The range the true value should fall in about 90% of the time, if the model is well calibrated.',
  gravity: 'Without gravity, hot gas does not rise, so flames turn round and get oxygen only by slow diffusion.',
  p_o2: 'Oxygen partial pressure: the part of the total pressure that comes from oxygen.',
  score: 'How relevant an investigation is to the selected habitat. Each part of the score is shown below it.',
}

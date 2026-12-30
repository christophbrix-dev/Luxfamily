// Open-Meteo: free, no API key required. For the start page.
import type { LocalizedString } from "@/src/data/places";

const CITY = { lat: 49.6116, lng: 6.1319 };

export type WeatherSnapshot = {
  temperature: number;
  weatherCode: number;
  isDay: boolean;
};

// Every WMO code Open-Meteo sends. The table had 13 of 28, and a missing one was
// shown as "Cloudy" — moderate snowfall among them.
export const WEATHER_DESCRIPTIONS: Record<number, LocalizedString & { icon: string }> = {
  0: { en: "Clear", de: "Klar", fr: "Dégagé", lb: "Kloer", pt: "Céu limpo", icon: "sunny-outline" },
  1: { en: "Mostly clear", de: "Heiter", fr: "Plutôt dégagé", lb: "Haaptsächlech kloer", pt: "Pouco nublado", icon: "partly-sunny-outline" },
  2: { en: "Partly cloudy", de: "Teils bewölkt", fr: "Partiellement nuageux", lb: "Deelweis bewëlkt", pt: "Parcialmente nublado", icon: "partly-sunny-outline" },
  3: { en: "Cloudy", de: "Bewölkt", fr: "Nuageux", lb: "Bewëlkt", pt: "Nublado", icon: "cloud-outline" },
  45: { en: "Foggy", de: "Neblig", fr: "Brouillard", lb: "Niwweleg", pt: "Nevoeiro", icon: "cloudy-outline" },
  48: { en: "Foggy", de: "Neblig", fr: "Brouillard", lb: "Niwweleg", pt: "Nevoeiro", icon: "cloudy-outline" },
  51: { en: "Drizzle", de: "Nieselregen", fr: "Bruine", lb: "Fiselreen", pt: "Chuvisco", icon: "rainy-outline" },
  53: { en: "Drizzle", de: "Nieselregen", fr: "Bruine", lb: "Fiselreen", pt: "Chuvisco", icon: "rainy-outline" },
  55: { en: "Drizzle", de: "Nieselregen", fr: "Bruine", lb: "Fiselreen", pt: "Chuvisco", icon: "rainy-outline" },
  56: { en: "Freezing rain", de: "Gefrierender Regen", fr: "Pluie verglaçante", lb: "Äisreen", pt: "Chuva gelada", icon: "rainy-outline" },
  57: { en: "Freezing rain", de: "Gefrierender Regen", fr: "Pluie verglaçante", lb: "Äisreen", pt: "Chuva gelada", icon: "rainy-outline" },
  66: { en: "Freezing rain", de: "Gefrierender Regen", fr: "Pluie verglaçante", lb: "Äisreen", pt: "Chuva gelada", icon: "rainy-outline" },
  67: { en: "Freezing rain", de: "Gefrierender Regen", fr: "Pluie verglaçante", lb: "Äisreen", pt: "Chuva gelada", icon: "rainy-outline" },
  61: { en: "Rain", de: "Regen", fr: "Pluie", lb: "Reen", pt: "Chuva", icon: "rainy-outline" },
  63: { en: "Rain", de: "Regen", fr: "Pluie", lb: "Reen", pt: "Chuva", icon: "rainy-outline" },
  65: { en: "Heavy rain", de: "Starker Regen", fr: "Forte pluie", lb: "Staarke Reen", pt: "Chuva forte", icon: "rainy-outline" },
  71: { en: "Snow", de: "Schnee", fr: "Neige", lb: "Schnéi", pt: "Neve", icon: "snow-outline" },
  73: { en: "Snow", de: "Schnee", fr: "Neige", lb: "Schnéi", pt: "Neve", icon: "snow-outline" },
  75: { en: "Snow", de: "Schnee", fr: "Neige", lb: "Schnéi", pt: "Neve", icon: "snow-outline" },
  77: { en: "Snow", de: "Schnee", fr: "Neige", lb: "Schnéi", pt: "Neve", icon: "snow-outline" },
  85: { en: "Snow", de: "Schnee", fr: "Neige", lb: "Schnéi", pt: "Neve", icon: "snow-outline" },
  86: { en: "Snow", de: "Schnee", fr: "Neige", lb: "Schnéi", pt: "Neve", icon: "snow-outline" },
  80: { en: "Showers", de: "Schauer", fr: "Averses", lb: "Schaueren", pt: "Aguaceiros", icon: "rainy-outline" },
  81: { en: "Showers", de: "Schauer", fr: "Averses", lb: "Schaueren", pt: "Aguaceiros", icon: "rainy-outline" },
  82: { en: "Showers", de: "Schauer", fr: "Averses", lb: "Schaueren", pt: "Aguaceiros", icon: "rainy-outline" },
  95: { en: "Thunderstorm", de: "Gewitter", fr: "Orage", lb: "Donnerwieder", pt: "Trovoada", icon: "thunderstorm-outline" },
  96: { en: "Thunderstorm", de: "Gewitter", fr: "Orage", lb: "Donnerwieder", pt: "Trovoada", icon: "thunderstorm-outline" },
  99: { en: "Thunderstorm", de: "Gewitter", fr: "Orage", lb: "Donnerwieder", pt: "Trovoada", icon: "thunderstorm-outline" },
};

// Two parts of the start page ask, at the same moment. One request answers both,
// and it is good for ten minutes; a failure is not kept.
let asked: { at: number; where: string; answer: Promise<WeatherSnapshot | null> } | null = null;

/** The weather in the middle of a canton: in the north it snows while the city has rain. */
export function fetchWeather(point: { lat: number; lng: number } = CITY): Promise<WeatherSnapshot | null> {
  const where = `latitude=${point.lat}&longitude=${point.lng}`;
  if (!asked || asked.where !== where || Date.now() - asked.at > 600_000) {
    const mine = { at: Date.now(), where, answer: loadWeather(where) };
    asked = mine;
    void mine.answer.then((snap) => {
      if (!snap && asked === mine) asked = null;
    });
  }
  return asked.answer;
}

async function loadWeather(where: string): Promise<WeatherSnapshot | null> {
  const url = `https://api.open-meteo.com/v1/forecast?${where}&current=temperature_2m,weather_code,is_day&timezone=Europe%2FLuxembourg`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const c = json?.current;
    if (!c) return null;
    return {
      temperature: Math.round(c.temperature_2m),
      weatherCode: c.weather_code,
      isDay: c.is_day === 1,
    };
  } catch {
    return null;
  }
}

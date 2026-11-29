/**
 * Cities with an ATM area in the API (`CITY_BBOX` in `api/src/public/public.service.ts`) – the manual choice after a
 * location refusal and on the web (P-22, P-23). Exactly the names the API expects in `?city=`; keep in step with the API.
 */
export const ATM_CITIES: readonly string[] = [
  'Dąbrowa Górnicza',
  'Gdańsk',
  'Gliwice',
  'Katowice',
  'Kraków',
  'Poznań',
  'Warszawa',
  'Wrocław',
];

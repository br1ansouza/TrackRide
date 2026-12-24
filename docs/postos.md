# Catálogo de postos do TrackRide

O APK inclui os arquivos de postos do Brasil. A primeira consulta lê apenas as regiões que
cruzam o trecho solicitado. A busca de candidatos e o uso desses dados para sugerir abrigo
funcionam sem consultar provedores externos. Para sugerir uma parada na rota, o app ainda
consulta a matriz de distâncias do OSRM e recalcula a rota quando o usuário aceita a sugestão.
A disponibilidade dos postos e o horário de funcionamento podem mudar entre versões.

Na web, `GET /api/fuel-stations` consulta os mesmos arquivos. O parâmetro `radius` está em
metros e define a margem do retângulo ao redor de um ponto ou de um trecho. O filtro de
distância ao traçado é aplicado no cliente. Exemplos de consultas locais

```sh
curl 'http://localhost:5173/api/fuel-stations?lat=-28.026&lon=-48.631&radius=10000'
curl 'http://localhost:5173/api/fuel-stations?path=-28.03,-48.63;-28.01,-48.62&radius=5000'
```

Uma resposta vazia indica que o catálogo não contém postos naquela área. Uma falha ao ler
um arquivo esperado resulta em HTTP 503. No Android, se um arquivo local falhar, o app
tenta a API web. A sinalização de trânsito continua no Overpass.

## Atualizar os dados

Na raiz do projeto, use Python com pyosmium e Node 24. O extrato do Brasil ocupa cerca de
2 GB. Guarde o PBF fora do repositório. O processamento lê o arquivo em três passagens
para evitar manter todos os nós do país em memória.

```bash
set -eo pipefail
workdir=$(mktemp -d)
python3 -m venv "$workdir/venv"
"$workdir/venv/bin/python" -m pip install osmium==4.4.0
curl -fL https://download.geofabrik.de/south-america/brazil/brazil-latest.osm.pbf -o "$workdir/brazil.osm.pbf"
"$workdir/venv/bin/python" scripts/extract-fuel.py "$workdir/brazil.osm.pbf" | node scripts/build-fuel.mjs
cd frontend
npm run check
npm run test:e2e -- tests/fuel-catalog.spec.ts
```

Revise a data e a contagem em `frontend/src/lib/assets/fuel-manifest.json`. Distribua o
manifesto e `frontend/static/fuel/` juntos. A web recebe a atualização no deploy do frontend.
Para atualizar o catálogo local de um aparelho é necessário instalar o novo APK.

## Origem e licença

Dados © [colaboradores do OpenStreetMap](https://www.openstreetmap.org/copyright),
extraídos pela [Geofabrik](https://download.geofabrik.de/south-america/brazil.html).
O catálogo derivado em `frontend/static/fuel/` é distribuído sob a
[Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

A extração considera nós e vias com `amenity=fuel`. Para vias, usa o centro do retângulo
que contém os nós. O gerador descarta locais com acesso privado ou proibido e os que
informam apenas combustíveis gasosos. Mantém nome, coordenadas e bandeira reconhecida.
Os arquivos agrupam regiões de três graus e são ordenados por latitude.

import api from ".";
import { convertItemsToTiles } from "./formatters/ItemFormatter";
import { createAsyncValue } from "./asyncValue";

const handleResults = (response) => {
  return response
    .then(({ results }) => {
      let filteredItems = results.filter((r) => !r.adult);
      return convertItemsToTiles(filteredItems);
    })
    .catch((err) => {
      console.error("[HANDLE_RESULTS_ERROR] error:", err.message, err.stack);
      throw err;
    });
};

const fetchPopular = (type) => {
  return handleResults(api.get(`/${type}/popular`));
};

let genreListCache;
const fetchGenreMovies = (genres) => {
  const genreList =
    genreListCache || (genreListCache = api.get(`/genre/movie/list`));
  const targetGenre = Array.isArray(genres) ? genres : [genres];
  return genreList.then(({ genres }) => {
    let targetGenreIds: number[] = [];
    genres.forEach((item) => {
      if (targetGenre.includes(item.name)) targetGenreIds.push(item.id);
    });
    return handleResults(
      api.get(`/discover/movie?with_genres=${targetGenreIds.join()}`)
    );
  }).catch((err) => {
    console.error("[FETCH_GENRE_MOVIES_ERROR] genres:", genres, "error:", err.message, err.stack);
    throw err;
  });
};

type RowItem = {
  title: string;
  items: any;
  setItems?: any;
  type: "Poster" | "Hero" | "PosterTitle";
  height: number;
};

export function destroyData() {
  const heroRow = {
    title: "Best Adventure and Action movies",
    items: createAsyncValue(() => fetchGenreMovies(["adventure", "action"]))[0],
    type: "Hero",
    height: 800
  } as const;

  return {
    heroRow
  };
}
export function tmdbData() {
  const rows: RowItem[] = [];
  const popularMovies = createAsyncValue(() => fetchPopular("movie"));
  rows.push({
    title: "Popular Movies",
    items: popularMovies[0],
    setItems: popularMovies[1],
    type: "Poster",
    height: 328
  });

  rows.push({
    title: "Best Western movies",
    items: createAsyncValue(() => fetchGenreMovies(["Western"]))[0],
    type: "Hero",
    height: 720
  });

  rows.push({
    title: "Best Comedy movies",
    items: createAsyncValue(() => fetchGenreMovies(["Comedy"]))[0],
    type: "PosterTitle",
    height: 400
  });

  rows.push({
    title: "Popular TV shows",
    items: createAsyncValue(() => fetchPopular("tv"))[0],
    type: "PosterTitle",
    height: 400
  });

  const heroRow = {
    title: "Best Adventure and Action movies",
    items: createAsyncValue(() => fetchGenreMovies(["adventure", "action"]))[0],
    type: "Hero",
    height: 720
  } as const;
  rows.push(heroRow);

  rows.push({
    title: "Best Animations",
    items: createAsyncValue(() => fetchGenreMovies("Animation"))[0],
    type: "PosterTitle",
    height: 400
  });

  rows.push({
    title: "Best TV Movie Movies",
    items: createAsyncValue(() => fetchGenreMovies("TV Movie"))[0],
    type: "PosterTitle",
    height: 400
  });

  rows.push({
    title: "Best Science Fiction movies",
    items: createAsyncValue(() => fetchGenreMovies("Science Fiction"))[0],
    type: "Hero",
    height: 720
  });

  rows.push({
    title: "Best War Movies",
    items: createAsyncValue(() => fetchGenreMovies("War"))[0],
    type: "PosterTitle",
    height: 400
  });

  return {
    rows
  };
}

# Marga

A pathfinding and maze visualizer on a grid: draw walls and rough ground, generate mazes, and watch six search algorithms find their way.

## The name

*Marga* (मार्ग) is Sanskrit for path, road or way. It names exactly what the algorithms are looking for.

## Features

- **Searches:** A\*, Dijkstra, breadth-first search, bidirectional BFS, greedy best-first and depth-first search.
- **Heuristics** for A\* and greedy: Manhattan, Euclidean, octile, Chebyshev, and Manhattan ×2 (a weighted, inadmissible heuristic that is fast but may miss the shortest path).
- **Optional diagonal moves** at cost √2 × weight, without cutting wall corners.
- **Editing:** paint walls, paint weighted cells (cost 2 to 9), erase, and drag the start and end markers. Once a search has finished, every edit re-runs it instantly so you can watch the path react.
- **Maze generators:** recursive backtracker, randomized Prim's, randomized Kruskal's and recursive division. All produce perfect mazes where every open cell is reachable. Random walls and random weights are there too.
- **Stats:** cells visited, path length in steps, path cost, and search time in milliseconds (averaged over repeated runs because browser timers are coarse).
- Animated frontier and visited cells (the bidirectional search colors each side differently), adjustable speed, or skip the animation entirely.
- Keyboard: focus the grid, move a cursor with the arrow keys, Space paints with the current brush, S places the start, E places the end, F finds a path. Light and dark themes; reduced motion turns on "skip animation" by default.

## Run locally

Open `index.html` in a browser, or serve the folder:

```
python -m http.server 8000
# then visit http://localhost:8000
```

It is a static site and GitHub Pages ready.

## Usage examples

On an empty 40×20 grid with start and end 28 cells apart on the same row:

```
algorithm   visited   path length
astar            29            28
dijkstra        499            28
bfs             486            28
bidir           480            28
greedy           29            28
dfs             229           228
```

Generating a recursive backtracker maze and running A\* with the Manhattan heuristic shows, for example:

```
Cells visited 189   Path length 150   Path cost 150
A* found a path. Shortest when the heuristic never overestimates.
```

Draw a wall across the whole grid and the result changes to:

```
A* explored every reachable cell. The end is walled off.
```

## Notes on the algorithms

- BFS and bidirectional BFS minimize the number of steps and ignore weights; the cost shown is still the real cost of the path they return.
- Dijkstra and A\* with an admissible heuristic (Manhattan without diagonals; Euclidean, octile or Chebyshev with them) always return the cheapest path.
- Greedy best-first and DFS return a path, not necessarily a short one.

## License

MIT. See [LICENSE](LICENSE).

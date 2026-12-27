// Filling reached on the public test loads, in per cent of the container volume. From
// bench/results/full-support.csv; the comparison comes from research/akademik.md.
export interface Group { set: string; kinds: number; ours: number; best: number; by: string }
export interface Results { loads: number; seconds: number; groups: Group[] }

/** 100 loads in each group, every box with its whole base supported. */
export const RESULTS: Results = {
  loads: 1500, seconds: 10,
  groups: [
    { set: 'BR1', kinds: 3, ours: 95.005, best: 94.81, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR2', kinds: 5, ours: 95.717, best: 95.57, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR3', kinds: 8, ours: 96.082, best: 95.91, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR4', kinds: 10, ours: 95.969, best: 95.81, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR5', kinds: 12, ours: 95.867, best: 95.76, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR6', kinds: 15, ours: 95.747, best: 95.61, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR7', kinds: 20, ours: 95.330, best: 95.16, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR8', kinds: 30, ours: 94.752, best: 94.41, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR9', kinds: 40, ours: 94.167, best: 93.87, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR10', kinds: 50, ours: 93.687, best: 93.39, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR11', kinds: 60, ours: 93.013, best: 92.83, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR12', kinds: 70, ours: 92.457, best: 92.34, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR13', kinds: 80, ours: 91.955, best: 91.75, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR14', kinds: 90, ours: 91.319, best: 91.14, by: "BSG-VCS (Araya, Guerrero, Nuñez 2017)" },
    { set: 'BR15', kinds: 100, ours: 90.703, best: 90.59, by: "MLTrS (Liu et al. 2020)" },
  ],
}

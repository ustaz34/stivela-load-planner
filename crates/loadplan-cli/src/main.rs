mod advise;
mod bench;
mod check;
mod fuzz;
mod imm;
mod options;
mod pallets;
mod plan;
mod real;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("bench") => bench::run(&args[1..]),
        Some("plan") => plan::run(&args[1..]),
        Some("check") => check::run(&args[1..]),
        Some("pallets") => pallets::run(&args[1..]),
        Some("advise") => advise::run(&args[1..]),
        Some("fuzz") => fuzz::run(&args[1..]),
        Some("real") => real::run(&args[1..]),
        _ => {
            eprintln!("usage: {}", plan::USAGE);
            eprintln!("       loadplan check load.json plan.json [--repeat 1]");
            eprintln!("       {}", pallets::USAGE);
            eprintln!("       {}", advise::USAGE);
            eprintln!("       loadplan fuzz [--seconds 60] [--seed 1]");
            eprintln!("       loadplan bench [--set BR1,BR7] [--time 10] [--limit 20] [--threads 4] [--support]");
            eprintln!("       loadplan bench --imm [--time 5] [--threads 2] [--support]");
            eprintln!(
                "       loadplan real [--time 3] [--threads 2] [--set 1] [--only tekstil,gida] [--support 0.75] [--level 4] [--out rows.json]"
            );
            std::process::exit(2);
        }
    }
}

// "What Renown changes" on the Season 0 page: a card for each headline
// change, what stays the same, and every change line by line, folded.

import { ChangeArt } from "./change-art";
import { CHANGES, SAME, VERSUS } from "./season-facts";

/** Renown against stock Mann vs. Machine. */
export function SeasonVersus() {
	return (
		<section aria-labelledby="versus-title" className="s0-versus" id="versus">
			<header className="s0-versus__head">
				<span className="s0-part__number">Read this first</span>
				<h2 id="versus-title">What Renown changes</h2>
				<p>Played Mann vs. Machine before? These are the big ones.</p>
			</header>
			<ul className="s0-changes">
				{CHANGES.map((change) => (
					<li key={change.title}>
						<span className="s0-sticker">Changed</span>
						<ChangeArt art={change.art} />
						<h3>{change.title}</h3>
						<p>{change.line}</p>
						<small>
							<span>Normal MvM:</span> {change.stock}
						</small>
					</li>
				))}
			</ul>
			<div className="s0-versus__same">
				<b>Still the MvM you know</b>
				<ul>
					{SAME.map((item) => (
						<li key={item}>{item}</li>
					))}
				</ul>
			</div>
			<details className="s0-versus__more motion-details">
				<summary>Every change, line by line</summary>
				<table className="s0-versus__sheet">
					<thead>
						<tr>
							<th scope="col">
								<span className="s0-sr">What</span>
							</th>
							<th className="is-stock" scope="col">
								Normal MvM
							</th>
							<th className="is-renown" scope="col">
								Renown
							</th>
						</tr>
					</thead>
					<tbody>
						{VERSUS.map(([what, stock, renown]) => (
							<tr key={what}>
								<th scope="row">{what}</th>
								<td className="is-stock">{stock}</td>
								<td className="is-renown">{renown}</td>
							</tr>
						))}
					</tbody>
				</table>
			</details>
		</section>
	);
}

// The site's reward grants and XP grants name what gave them by an id. These
// are the words the account history shows for them.

const GRANT_SOURCES: Readonly<Record<string, string>> = {
	birthday: "Birthday",
	"birthday-cake": "Birthday",
	"birthday-cake-giver": "Birthday",
	"birthday-cake-whole": "Birthday",
	"community-goal": "Community contract",
	"daily-duty": "Daily duty",
	levels: "Levels",
	"recruit-drive": "Recruit Drive",
	"season-pass": "Season pass",
	"tf-birthday": "Team Fortress birthday",
};

export function grantSource(source: string): string {
	if (source.startsWith("surge-")) {
		return "Surge";
	}
	return GRANT_SOURCES[source] ?? "Renown";
}

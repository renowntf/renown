/*
 * Trails Chroma - effects.inc file
 * by: Nickelony
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

// The trail of each client and the state of its special effects. Renown's unit
// tests include this file too (renown/trails_tests.inc).

int gI_SelectedTrail[MAXPLAYERS + 1] = { TRAILS_NONE, ... };

SpectrumCycleMode gM_SpectrumCycleMode[MAXPLAYERS + 1] = { SpectrumCycleMode_Off, ... }; // Used to determine which color shift cycle is currently being processed (e.g. Red -> Yellow, Yellow -> Green etc.)
BreathingMode gM_BreathingMode[MAXPLAYERS + 1] = { BreathingMode_Off, ... }; // Used to determine whether the trail is fading in (inhale) or fading out (exhale) in the current cycle
BowMode gM_BowMode[MAXPLAYERS + 1] = { BowMode_Off, ... }; // Used to determine whether the trail is expanding or shrinking in the current cycle

TrailColor gC_DynamicColor[MAXPLAYERS + 1]; // Used to store RGBA values for special effects (such as Spectrum Cycle)
int gI_DynamicAlpha[MAXPLAYERS + 1]; // Used for breathing trails
float gF_DynamicWidth[MAXPLAYERS + 1]; // Used for bow trails

// The trail a client saved. False when there is none.
bool SelectSavedTrail(int client, const char[] choiceCookie)
{
	if (IsNullStringOrEmpty(choiceCookie))
		return false;

	gI_SelectedTrail[client] = StringToInt(choiceCookie);
	StartSelectedTrailEffects(client);
	return true;
}

// A saved trail that is not in the list (any more), or a list that is not read yet
bool IsTrailInList(int choice)
{
	return 0 <= choice < gI_TrailCount;
}

// The menu starts the effects of a trail that is picked. A saved one needs it too, or it stays black or invisible.
void StartSelectedTrailEffects(int client)
{
	int choice = gI_SelectedTrail[client];

	if (IsTrailInList(choice))
		UpdateSpecialEffectModes(client, gT_Trails[choice]);
	else
		DisableAllSpecialEffects(client);
}

void GetClientSpecificWidthFromTrail(int client, Trail trail, float& buffer)
{
	if (IsBowTrail(trail))
	{
		DoBowResizeCycle(gF_DynamicWidth[client], gM_BowMode[client], trail.BowMinWidth, trail.BowMaxWidth, trail.BowTransformSpeed);
		buffer = gF_DynamicWidth[client];
	}
	else
		buffer = trail.Width;
}

void GetClientSpecificColorFromTrail(int client, Trail trail, TrailColor buffer)
{
	switch (trail.ColorType)
	{
		case ColorType_SpectrumCycle:
		{
			DoSpectrumCycle(gC_DynamicColor[client], gM_SpectrumCycleMode[client], trail.SpectrumCycleSpeed);
			CopyColor(buffer, gC_DynamicColor[client]);
		}
		case ColorType_VelocityBased:
		{
			float absVelocity[3];
			GetEntPropVector(client, Prop_Data, "m_vecAbsVelocity", absVelocity);
			float playerSpeed = SquareRoot(Pow(absVelocity[0], 2.0) + Pow(absVelocity[1], 2.0));

			SpeedToColor(buffer, playerSpeed);
			buffer.A = trail.Color.A;
		}
		default:
			CopyColor(buffer, trail.Color);
	}

	if (IsBreathingTrail(trail))
	{
		DoColorBreathing(gI_DynamicAlpha[client], gM_BreathingMode[client], trail.BreathingMinAlpha, trail.BreathingMaxAlpha, trail.BreathingSpeed);
		buffer.A = gI_DynamicAlpha[client];
	}
}

void UpdateSpecialEffectModes(int client, Trail trail)
{
	if (trail.ColorType == ColorType_SpectrumCycle)
	{
		gC_DynamicColor[client].R = gC_DynamicColor[client].G = gC_DynamicColor[client].B = 0;
		gM_SpectrumCycleMode[client] = SpectrumCycleMode_RedToYellow;
	}
	else
		gM_SpectrumCycleMode[client] = SpectrumCycleMode_Off;

	if (IsBreathingTrail(trail))
	{
		gI_DynamicAlpha[client] = trail.BreathingMinAlpha;
		gM_BreathingMode[client] = BreathingMode_Inhale;
	}
	else
		gM_BreathingMode[client] = BreathingMode_Off;

	if (IsBowTrail(trail))
	{
		gF_DynamicWidth[client] = trail.BowMinWidth;
		gM_BowMode[client] = BowMode_Expand;
	}
	else
		gM_BowMode[client] = BowMode_Off;
}

void DisableAllSpecialEffects(int client)
{
	gM_SpectrumCycleMode[client] = SpectrumCycleMode_Off;
	gM_BreathingMode[client] = BreathingMode_Off;
	gM_BowMode[client] = BowMode_Off;
}

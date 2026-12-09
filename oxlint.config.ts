import { shun_shobon } from "@shun-shobon/oxlint-config";
import type { OxlintOverride } from "oxlint";

const LAYER_MESSAGE = "レイヤーの依存方向に反します。AGENTS.md の「構成」を参照してください";

function restrict(files: string, forbidden: string[]): OxlintOverride {
	return {
		files: [files],
		rules: {
			"no-restricted-imports": [
				"error",
				{ patterns: [{ group: forbidden, message: LAYER_MESSAGE }] },
			],
		},
	};
}

export default shun_shobon(
	{},
	{
		overrides: [
			restrict("src/discord/**", [
				"../tools/*",
				"../index",
				"../access",
				"../env",
				"../http-response",
				"agents/*",
				"@modelcontextprotocol/*",
			]),
			restrict("src/tools/**", [
				"../index",
				"../access",
				"../env",
				"../http-response",
				"agents/*",
				"jose",
			]),
		],
	},
);

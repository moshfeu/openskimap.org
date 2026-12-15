import { Box, Dialog, Typography } from "@mui/material";
import * as React from "react";
import { versionLabel } from "../Version";
import EventBus from "./EventBus";
import Settings from "./Settings";
import { UnitSystem } from "./utils/UnitHelpers";

export const SettingsModal: React.FunctionComponent<{
  open: boolean;
  unitSystem: UnitSystem;
  terrainInspectorEnabled: boolean;
  terrainExaggeration: number;
  eventBus: EventBus;
}> = (props) => {
  return (
    <Dialog
      open={props.open}
      onClose={() => {
        props.eventBus.closeSettings();
      }}
    >
      <Box sx={{ p: 4 }}>
        <Settings
          eventBus={props.eventBus}
          unitSystem={props.unitSystem}
          terrainInspectorEnabled={props.terrainInspectorEnabled}
          terrainExaggeration={props.terrainExaggeration}
        />
        {versionLabel() && (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 3 }}
          >
            {versionLabel()}
          </Typography>
        )}
      </Box>
    </Dialog>
  );
};

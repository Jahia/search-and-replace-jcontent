import {useCallback, useEffect, useRef, useState} from 'react';
import {useApolloClient} from '@apollo/client';
import {shallowEqual, useDispatch, useSelector} from 'react-redux';
import gql from 'graphql-tag';
import {ContentSidePanel, ContentSidePanelNodeFragment, cmSetSidePanelSelection} from '@jahia/jcontent';
import type {ContentSidePanelNode, SidePanelThunk} from '@jahia/jcontent';

const SIDE_PANEL_NODE_QUERY = ContentSidePanelNodeFragment ? gql`
    query SearchAndReplaceSidePanelNode($uuid: String!) {
        jcr(workspace: EDIT) {
            nodeById(uuid: $uuid) {
                ...ContentSidePanelNode
            }
        }
    }
    ${ContentSidePanelNodeFragment}
` : null;

/** Whether jContent exports its side panel: jContent 3.8.0 and later */
const HAS_SIDE_PANEL = Boolean(ContentSidePanel && cmSetSidePanelSelection && SIDE_PANEL_NODE_QUERY);

interface JContentState {
    jcontent?: {
        sidePanelSelection?: string | null;
        previewIsFullScreen?: boolean;
    };
}

interface SidePanelNodeData {
    jcr?: {nodeById?: ContentSidePanelNode | null};
}

/**
 * The side panel of jContent for a result: preview, details, history and usages of the item. jContent keeps
 * the open panel in its store as a path, `state.jcontent.sidePanelSelection`, and its close button
 * clears that path; the panel takes the node itself, which this hook reads by uuid.
 */
export const useResultSidePanel = () => {
    const client = useApolloClient();
    // The store of jContent runs thunks, which the type of dispatch does not know
    const dispatch = useDispatch() as unknown as (thunk: SidePanelThunk) => void;
    const {sidePanelSelection, previewIsFullScreen} = useSelector((state: JContentState) => ({
        sidePanelSelection: state.jcontent?.sidePanelSelection,
        previewIsFullScreen: Boolean(state.jcontent?.previewIsFullScreen)
    }), shallowEqual);
    const [node, setNode] = useState<ContentSidePanelNode | null>(null);
    // Two quick clicks: only the last item opens
    const requested = useRef<string | null>(null);

    // Closed by its own button, or by anything else that writes the store
    useEffect(() => {
        if (!sidePanelSelection) {
            setNode(null);
        }
    }, [sidePanelSelection]);

    // The store outlives this screen: close the panel when the screen goes, so no other screen opens on it
    useEffect(() => () => {
        if (HAS_SIDE_PANEL && cmSetSidePanelSelection) {
            dispatch(cmSetSidePanelSelection(null));
        }
    }, [dispatch]);

    const openSidePanel = useCallback((uuid: string) => {
        if (!SIDE_PANEL_NODE_QUERY) {
            return;
        }

        requested.current = uuid;
        client.query<SidePanelNodeData>({query: SIDE_PANEL_NODE_QUERY, variables: {uuid}, fetchPolicy: 'network-only'})
            .then(({data}) => {
                const found = data?.jcr?.nodeById;
                if (found && requested.current === uuid && cmSetSidePanelSelection) {
                    setNode(found);
                    dispatch(cmSetSidePanelSelection(found.path));
                }
            })
            .catch(error => console.error('Search and Replace: cannot open the side panel', error));
    }, [client, dispatch]);

    const isOpen = HAS_SIDE_PANEL && Boolean(node) && sidePanelSelection === node?.path;

    return {
        node,
        /** Undefined when jContent does not export its side panel */
        openSidePanel: HAS_SIDE_PANEL ? openSidePanel : undefined,
        /** The uuid of the item the panel shows */
        previewedUuid: isOpen ? node?.uuid : undefined,
        /** The panel takes the whole screen: the results hide, as jContent's list does */
        isFullScreen: isOpen && previewIsFullScreen
    };
};

export type ResultSidePanelState = ReturnType<typeof useResultSidePanel>;

interface ResultSidePanelProps {
    readonly node: ContentSidePanelNode | null;
}

/** The panel of jContent itself; it shows only while the store holds a path, and sets its own width */
export const ResultSidePanel = ({node}: ResultSidePanelProps) => (HAS_SIDE_PANEL && ContentSidePanel ? <ContentSidePanel node={node}/> : null);
